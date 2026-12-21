import { useCallback, useEffect, useState } from 'react'
import { getSession } from '@/api/interviews'
import type { SessionDetailResponse, SessionStatus } from '@/api/types'
import { InterviewView } from '@/components/interview/interview-view'
import { FullPageLoading } from '@/components/require-auth'
import { SessionAbandoned, SessionFinished, SessionLoadError, SessionNoAnswer } from '@/components/session-notice'
import { clearAnswerDrafts } from '@/lib/answer-draft'

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error'; error: unknown }
  | { kind: 'closed'; status: SessionStatus }
  /** receivedAt: 응답을 받은 시각(performance.now). answerRemainingSec는 이때부터 흐른다 */
  | { kind: 'ready'; session: SessionDetailResponse; receivedAt: number }

/** 처음 시작·새로고침·이어하기 모두 서버의 세션 상세로 진행 상태를 정한 뒤 면접 화면을 연다 (5-1 문서 3-3) */
export function InterviewLoader({ sessionId }: { sessionId: number }) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)

  const close = useCallback(
    (status: SessionStatus) => {
      clearAnswerDrafts(sessionId)
      setState({ kind: 'closed', status })
    },
    [sessionId],
  )

  useEffect(() => {
    const controller = new AbortController()
    getSession(sessionId, controller.signal).then(
      (session) => {
        if (controller.signal.aborted) return
        if (session.status === 'IN_PROGRESS') setState({ kind: 'ready', session, receivedAt: performance.now() })
        else close(session.status)
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ kind: 'error', error })
      },
    )
    return () => controller.abort()
  }, [sessionId, attempt, close])

  if (state.kind === 'loading') return <FullPageLoading label="면접을 불러오는 중..." />
  if (state.kind === 'ready') {
    return <InterviewView session={state.session} receivedAt={state.receivedAt} onClosed={close} />
  }
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      {state.kind === 'error' ? (
        <SessionLoadError
          title="면접을 불러오지 못했습니다"
          error={state.error}
          onRetry={() => {
            setState({ kind: 'loading' })
            setAttempt((n) => n + 1)
          }}
        />
      ) : state.status === 'ABANDONED' ? (
        <SessionAbandoned />
      ) : state.status === 'NO_ANSWER' ? (
        <SessionNoAnswer />
      ) : (
        <SessionFinished sessionId={sessionId} />
      )}
    </div>
  )
}
