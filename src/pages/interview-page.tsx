import { useMemo } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { AlertTriangle } from 'lucide-react'
import { loadSessionHandoff } from '@/api/session-handoff'
import { InterviewView } from '@/components/interview/interview-view'
import { buttonVariants } from '@/components/ui/button'
import { parseSessionId } from '@/lib/session-id'

export function InterviewPage() {
  const params = useParams()
  const sessionId = parseSessionId(params.sessionId)
  // 세션 생성 응답(maxQuestions·진행 중 질문). 같은 탭에서 대기실을 거쳐 왔을 때만 있다.
  const handoff = useMemo(() => (sessionId === null ? null : loadSessionHandoff(sessionId)), [sessionId])

  if (sessionId === null) return <Navigate to="/setup" replace />

  return (
    <>
      <title>모의 면접 진행 중 | ai-interview</title>
      {handoff === null ? (
        <InterviewUnavailable sessionId={sessionId} />
      ) : (
        <InterviewView key={sessionId} sessionId={sessionId} handoff={handoff} />
      )}
    </>
  )
}

/** 세션 생성 응답이 없어(다른 탭·브라우저에서 연 경우 등) 면접을 이어갈 수 없을 때 */
function InterviewUnavailable({ sessionId }: { sessionId: number }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-16 text-center" role="alert">
      <AlertTriangle className="size-8 text-destructive" aria-hidden="true" />
      <h1 className="text-lg font-medium">면접 진행 정보를 찾을 수 없습니다</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        면접은 시작한 브라우저 탭에서만 이어서 진행할 수 있습니다. 새 면접을 시작하거나, 이미 종료한 면접이면 리포트를
        확인해 주세요.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link to="/setup" className={buttonVariants({ size: 'lg', className: 'h-10 px-4' })}>
          새 면접 시작하기
        </Link>
        <Link
          to={`/report/${sessionId}`}
          className={buttonVariants({ variant: 'outline', size: 'lg', className: 'h-10 px-4' })}
        >
          리포트 보기
        </Link>
      </div>
    </div>
  )
}
