import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CirclePause,
  CircleSlash,
  Loader2,
  MicVocal,
  PlayCircle,
} from 'lucide-react'
import { errorMessage, isAbortError } from '@/api/errors'
import { getSessions } from '@/api/interviews'
import type { SessionStatus, SessionSummaryResponse } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { FullPageLoading } from '@/components/require-auth'
import { Button, buttonVariants } from '@/components/ui/button'
import { formatDate } from '@/lib/date-format'
import { EXPERIENCE_LABEL, OCCUPATION_LABEL } from '@/lib/interview-labels'
import { formatScore } from '@/lib/score'
import { cn } from '@/lib/utils'
import { useNotificationSignal } from '@/notifications/notification-context'

/** 한 번에 불러오는 이력 수 */
export const HISTORY_PAGE_SIZE = 20

const STATUS_META: Record<SessionStatus, { label: string; className: string; icon: typeof CircleCheck }> = {
  COMPLETED: { label: '분석 완료', className: 'bg-success/10 text-success', icon: CircleCheck },
  ANALYZING: { label: '분석 중', className: 'bg-secondary text-secondary-foreground', icon: Loader2 },
  FAILED: { label: '분석 실패', className: 'bg-destructive/10 text-destructive', icon: CircleAlert },
  IN_PROGRESS: { label: '진행 중', className: 'bg-muted text-muted-foreground', icon: PlayCircle },
  NO_ANSWER: { label: '답변이 없어 종료됨', className: 'bg-muted text-muted-foreground', icon: CircleSlash },
  ABANDONED: { label: '중단됨', className: 'bg-muted text-muted-foreground', icon: CirclePause },
}

type HistoryState =
  | { kind: 'loading' }
  | { kind: 'error'; error: unknown }
  | { kind: 'ready'; items: SessionSummaryResponse[]; totalElements: number; nextPage: number | null }

export function HistoryView() {
  const { user } = useAuth()
  const [state, setState] = useState<HistoryState>({ kind: 'loading' })
  const [moreLoading, setMoreLoading] = useState(false)
  const [moreError, setMoreError] = useState<unknown>(null)
  const controllerRef = useRef<AbortController | null>(null)
  const moreControllerRef = useRef<AbortController | null>(null)

  /**
   * 첫 페이지를 불러온다.
   * - replace: 목록을 첫 페이지로 바꾼다 (처음 진입·다시 시도)
   * - merge: 알림을 받았을 때. 이미 불러온 행은 새 값으로 바꾸고 새 면접은 앞에 붙인다. 더 불러온 페이지는 유지한다
   */
  const loadFirst = useCallback((mode: 'replace' | 'merge') => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    getSessions({ page: 0, size: HISTORY_PAGE_SIZE }, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return
        const firstNext = page.page + 1 < page.totalPages ? page.page + 1 : null
        setState((prev) => {
          if (mode === 'replace' || prev.kind !== 'ready') {
            return { kind: 'ready', items: page.content, totalElements: page.totalElements, nextPage: firstNext }
          }
          const fresh = new Map(page.content.map((i) => [i.sessionId, i]))
          const known = new Set(prev.items.map((i) => i.sessionId))
          return {
            kind: 'ready',
            items: [
              ...page.content.filter((i) => !known.has(i.sessionId)),
              ...prev.items.map((i) => fresh.get(i.sessionId) ?? i),
            ],
            totalElements: page.totalElements,
            nextPage: prev.nextPage,
          }
        })
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return
        setState((prev) => (prev.kind === 'ready' ? prev : { kind: 'error', error }))
      },
    )
  }, [])

  useEffect(() => {
    loadFirst('replace')
    return () => {
      controllerRef.current?.abort()
      moreControllerRef.current?.abort()
    }
  }, [loadFirst])

  // 분석 완료·실패 알림(또는 재연결)을 받으면 상태 배지·점수를 서버 값으로 맞춘다
  useNotificationSignal((signal) => {
    if (signal.type !== 'CONNECTED' || signal.reconnected) loadFirst('merge')
  })

  function retry() {
    setState({ kind: 'loading' })
    loadFirst('replace')
  }

  function loadMore() {
    if (state.kind !== 'ready' || state.nextPage === null || moreLoading) return
    const pageNo = state.nextPage
    const controller = new AbortController()
    moreControllerRef.current = controller
    setMoreLoading(true)
    setMoreError(null)
    getSessions({ page: pageNo, size: HISTORY_PAGE_SIZE }, controller.signal)
      .then(
        (page) => {
          if (controller.signal.aborted) return
          setState((prev) => {
            if (prev.kind !== 'ready') return prev
            // 그 사이 새 면접이 생기면 페이지 경계가 밀려 중복될 수 있으므로 sessionId로 거른다
            const seen = new Set(prev.items.map((i) => i.sessionId))
            return {
              kind: 'ready',
              items: [...prev.items, ...page.content.filter((i) => !seen.has(i.sessionId))],
              totalElements: page.totalElements,
              nextPage: page.page + 1 < page.totalPages ? page.page + 1 : null,
            }
          })
        },
        (error: unknown) => {
          if (!controller.signal.aborted && !isAbortError(error)) setMoreError(error)
        },
      )
      .finally(() => {
        if (moreControllerRef.current === controller) setMoreLoading(false)
      })
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">내 면접 이력</h1>
          <p className="text-muted-foreground">{user?.name ?? '회원'}님이 진행한 모의 면접 기록입니다.</p>
        </div>
        {state.kind === 'ready' && state.items.length > 0 && <HistoryStats state={state} />}
      </div>

      {state.kind === 'loading' && <FullPageLoading label="면접 이력을 불러오는 중..." />}
      {state.kind === 'error' && (
        <section
          className="flex flex-col items-center gap-4 rounded-2xl border bg-card px-6 py-12 text-center"
          role="alert"
        >
          <CircleAlert className="size-8 text-destructive" aria-hidden="true" />
          <h2 className="font-bold">면접 이력을 불러오지 못했습니다</h2>
          <p className="text-sm text-muted-foreground">{errorMessage(state.error)}</p>
          <Button size="lg" className="h-10 px-4" onClick={retry}>
            다시 시도
          </Button>
        </section>
      )}
      {state.kind === 'ready' && state.items.length === 0 && <HistoryEmpty />}
      {state.kind === 'ready' && state.items.length > 0 && (
        <>
          <ul className="flex flex-col overflow-hidden rounded-2xl border bg-card" aria-label="면접 이력">
            {state.items.map((item) => (
              <HistoryRow key={item.sessionId} item={item} />
            ))}
          </ul>
          {moreError !== null && (
            <p className="text-center text-sm text-destructive" role="alert">
              이력을 더 불러오지 못했습니다. {errorMessage(moreError)}
            </p>
          )}
          {state.nextPage !== null && (
            <Button variant="outline" size="lg" className="mx-auto h-10 px-4" onClick={loadMore} disabled={moreLoading}>
              {moreLoading && <Loader2 className="animate-spin" aria-hidden="true" />}더 보기
            </Button>
          )}
        </>
      )}
    </div>
  )
}

function HistoryStats({ state }: { state: Extract<HistoryState, { kind: 'ready' }> }) {
  const scored = state.items.filter((i) => i.totalScore !== null)
  const avg = scored.length ? scored.reduce((s, i) => s + (i.totalScore ?? 0), 0) / scored.length : null
  const partial = state.items.length < state.totalElements
  return (
    <dl className="flex gap-6 rounded-2xl border bg-card px-5 py-3">
      <div>
        <dt className="text-xs text-muted-foreground">총 면접</dt>
        <dd className="font-mono text-xl font-medium tabular-nums">{state.totalElements}회</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">
          평균 점수{partial && <span className="ml-1">(최근 {state.items.length}회)</span>}
        </dt>
        <dd className="font-mono text-xl font-medium tabular-nums">{formatScore(avg)}점</dd>
      </div>
    </dl>
  )
}

function HistoryEmpty() {
  return (
    <section className="flex flex-col items-center gap-4 rounded-2xl border border-dashed bg-card px-6 py-16 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-secondary">
        <MicVocal className="size-7 text-primary" aria-hidden="true" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="font-bold">아직 진행한 면접이 없어요</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          첫 모의 면접을 시작하고 AI 코칭 리포트를 받아보세요.
        </p>
      </div>
      <Link to="/setup" className={buttonVariants({ size: 'lg', className: 'h-10 px-4' })}>
        첫 모의 면접 시작하기
      </Link>
    </section>
  )
}

function HistoryRow({ item }: { item: SessionSummaryResponse }) {
  const meta = STATUS_META[item.status]
  const inProgress = item.status === 'IN_PROGRESS'
  return (
    <li className="not-last:border-b">
      <Link
        to={inProgress ? `/interview/${item.sessionId}` : `/report/${item.sessionId}`}
        className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none md:px-5"
      >
        <div className="flex flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
          <span className="font-mono text-sm text-muted-foreground tabular-nums sm:w-24">
            {formatDate(item.createdAt)}
          </span>
          <span className="font-medium">
            {OCCUPATION_LABEL[item.occupation] ?? item.occupation}
            <span className="ml-1.5 text-sm font-normal text-muted-foreground">
              · {EXPERIENCE_LABEL[item.experience] ?? item.experience} · {item.questionCount}문항
            </span>
            {inProgress && (
              <span className="block text-xs font-normal text-muted-foreground">
                시작 후 24시간 안에 이어할 수 있어요
              </span>
            )}
          </span>
        </div>
        <span
          className={cn(
            'flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap',
            meta.className,
          )}
        >
          <meta.icon className={cn('size-3.5', item.status === 'ANALYZING' && 'animate-spin')} aria-hidden="true" />
          {meta.label}
        </span>
        <span className="w-12 text-right font-mono text-lg font-medium tabular-nums">
          {item.totalScore === null ? <span className="text-muted-foreground">-</span> : formatScore(item.totalScore)}
        </span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  )
}
