import { useCallback, useEffect, useRef, useState } from 'react'
import { hasErrorCode, isAbortError } from '@/api/errors'
import { finishSession, getReport, getSession } from '@/api/interviews'
import type { ReportResponse, SessionDetailResponse } from '@/api/types'
import { useLatest } from '@/hooks/use-latest'
import { useNotificationSignal } from '@/notifications/notification-context'

/**
 * 리포트 화면 상태. 세션 상태(서버 응답)로만 정한다 (주소 쿼리를 보지 않는다).
 * - loading: 첫 조회 중
 * - error: 첫 조회 실패 (SESSION_NOT_FOUND 포함)
 * - in-progress / analyzing / failed / no-answer / abandoned: 세션 status 그대로
 * - completed: 세션 COMPLETED + 리포트 조회 성공
 */
export type ReportView =
  | { kind: 'loading' }
  | { kind: 'error'; error: unknown }
  | { kind: 'in-progress'; session: SessionDetailResponse }
  | { kind: 'analyzing'; session: SessionDetailResponse }
  | { kind: 'failed'; session: SessionDetailResponse }
  | { kind: 'no-answer'; session: SessionDetailResponse }
  | { kind: 'abandoned'; session: SessionDetailResponse }
  | { kind: 'completed'; session: SessionDetailResponse; report: ReportResponse }

export type UseReportResult = {
  view: ReportView
  /** 조회를 다시 하는 중 (화면은 그대로 둔다) */
  refreshing: boolean
  /** 다시 조회가 실패했을 때의 에러. 화면은 직전 상태를 유지한다 */
  refreshError: unknown
  /** 세션 상태를 다시 조회한다 (수동 새로고침·에러 재시도) */
  refresh: () => void
  /** 재분석 요청 중 */
  reanalyzing: boolean
  reanalyzeError: unknown
  /** FAILED에서 finish를 다시 호출한다. 202 응답 status로 화면을 바꾼다 */
  reanalyze: () => void
}

async function fetchView(sessionId: number, signal: AbortSignal): Promise<ReportView> {
  const session = await getSession(sessionId, signal)
  switch (session.status) {
    case 'IN_PROGRESS':
      return { kind: 'in-progress', session }
    case 'ANALYZING':
      return { kind: 'analyzing', session }
    case 'FAILED':
      return { kind: 'failed', session }
    case 'NO_ANSWER':
      return { kind: 'no-answer', session }
    case 'ABANDONED':
      return { kind: 'abandoned', session }
    case 'COMPLETED':
      try {
        const report = await getReport(sessionId, signal)
        return { kind: 'completed', session, report }
      } catch (error) {
        // COMPLETED인데 리포트가 아직 없으면 분석 중으로 보여주고 다음 알림·새로고침을 기다린다
        if (hasErrorCode(error, 'REPORT_NOT_READY')) return { kind: 'analyzing', session }
        throw error
      }
  }
}

export function useReport(sessionId: number): UseReportResult {
  const [view, setView] = useState<ReportView>({ kind: 'loading' })
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState<unknown>(null)
  const [reanalyzing, setReanalyzing] = useState(false)
  const [reanalyzeError, setReanalyzeError] = useState<unknown>(null)

  // 마지막으로 시작한 조회만 반영한다 (알림·새로고침·재연결이 겹치면 앞선 요청을 취소)
  const controllerRef = useRef<AbortController | null>(null)
  const viewRef = useLatest(view)

  // setState는 응답 콜백에서만 한다 (effect 본문에서 동기 setState 금지)
  const load = useCallback(() => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    fetchView(sessionId, controller.signal)
      .then(
        (next) => {
          if (!controller.signal.aborted) setView(next)
        },
        (error: unknown) => {
          if (controller.signal.aborted || isAbortError(error)) return
          const current = viewRef.current.kind
          // 첫 조회(또는 아직 화면이 없을 때) 실패는 에러 화면, 이미 화면이 있으면 유지하고 안내만 한다
          if (current === 'loading' || current === 'error') setView({ kind: 'error', error })
          else setRefreshError(error)
        },
      )
      .finally(() => {
        if (controllerRef.current !== controller) return
        controllerRef.current = null
        setRefreshing(false)
      })
  }, [sessionId, viewRef])

  /** 화면을 유지한 채 다시 조회한다 */
  const reload = useCallback(() => {
    setRefreshing(true)
    setRefreshError(null)
    load()
  }, [load])

  useEffect(() => {
    load()
    return () => controllerRef.current?.abort()
  }, [load])

  // SSE: 이 세션의 완료·실패 알림이면 다시 조회한다. (재)연결되면 그 사이 놓친 이벤트를 보완하려고 다시 조회한다.
  useNotificationSignal((signal) => {
    const kind = viewRef.current.kind
    if (signal.type === 'CONNECTED') {
      // FAILED도 늦게 성공해 COMPLETED가 될 수 있으므로 다시 조회한다
      if (kind !== 'completed' && kind !== 'no-answer' && kind !== 'abandoned') {
        reload()
      }
      return
    }
    if (signal.data.sessionId === sessionId) reload()
  })

  const refresh = reload

  const reanalyzingRef = useRef(false)
  const reanalyze = useCallback(() => {
    if (reanalyzingRef.current) return
    reanalyzingRef.current = true
    setReanalyzing(true)
    setReanalyzeError(null)
    void (async () => {
      try {
        const response = await finishSession(sessionId)
        const current = viewRef.current
        if (response.status === 'ANALYZING' && current.kind === 'failed') {
          // 화면 상태는 서버 응답(202 status) 기준으로 바꾼다
          setView({ kind: 'analyzing', session: { ...current.session, status: 'ANALYZING' } })
        } else {
          reload()
        }
      } catch (error) {
        // 그 사이 상태가 바뀌었으면(COMPLETED 등) 다시 조회해 맞춘다
        if (hasErrorCode(error, 'INVALID_SESSION_STATUS')) reload()
        else setReanalyzeError(error)
      } finally {
        reanalyzingRef.current = false
        setReanalyzing(false)
      }
    })()
  }, [reload, sessionId, viewRef])

  return { view, refreshing, refreshError, refresh, reanalyzing, reanalyzeError, reanalyze }
}
