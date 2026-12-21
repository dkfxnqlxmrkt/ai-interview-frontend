// 면접·리포트 화면이 함께 쓰는 세션 안내 (조회 실패, 답변 없음, 중단됨, 이미 종료됨)
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { CircleAlert, CirclePause, CircleSlash, type LucideIcon } from 'lucide-react'
import { errorMessage, hasErrorCode, isApiError } from '@/api/errors'
import { Button, buttonVariants } from '@/components/ui/button'

export function SessionLoadError({
  title,
  error,
  retrying = false,
  onRetry,
}: {
  title: string
  error: unknown
  retrying?: boolean
  onRetry: () => void
}) {
  const notFound = hasErrorCode(error, 'SESSION_NOT_FOUND', 'NOT_FOUND')
  const traceId = isApiError(error) ? error.traceId : null
  return (
    <section
      className="flex flex-col items-center gap-4 rounded-2xl border bg-card px-6 py-12 text-center"
      role="alert"
    >
      <CircleAlert className="size-8 text-destructive" aria-hidden="true" />
      <h1 className="text-xl font-bold">{notFound ? '면접 기록을 찾을 수 없습니다' : title}</h1>
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
        {notFound ? '삭제되었거나 다른 계정의 면접입니다. 내 면접 이력에서 다시 선택해 주세요.' : errorMessage(error)}
      </p>
      {traceId && !notFound && <p className="font-mono text-xs text-muted-foreground">추적 ID: {traceId}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        {!notFound && (
          <Button size="lg" className="h-10 px-4" onClick={onRetry} disabled={retrying}>
            다시 시도
          </Button>
        )}
        <HistoryLink />
      </div>
    </section>
  )
}

/** 내용이 있는 답변 없이 끝난 면접. 최종 상태라 재분석·분석 대기가 없다 */
export function SessionNoAnswer() {
  return (
    <SessionNotice
      icon={CircleSlash}
      title="답변이 없어 종료됨"
      description="모든 문항이 비어 있어 리포트를 만들지 않았습니다. 새 면접을 시작해 답변해 보세요."
    >
      <NewInterviewLink />
    </SessionNotice>
  )
}

/** 시작 후 24시간 안에 끝내지 않은 면접. 이어하기·리포트·재분석이 없다 */
export function SessionAbandoned() {
  return (
    <SessionNotice
      icon={CirclePause}
      title="중단된 면접입니다"
      description="면접을 시작한 뒤 24시간 안에 끝내지 않아 중단되었습니다. 이어서 진행할 수 없고 리포트도 만들어지지 않습니다."
    >
      <NewInterviewLink />
    </SessionNotice>
  )
}

/** 면접 화면에 들어왔지만 이미 종료(분석 중·완료·실패)된 면접 */
export function SessionFinished({ sessionId }: { sessionId: number }) {
  return (
    <SessionNotice
      icon={CircleSlash}
      title="이미 종료된 면접입니다"
      description="이 면접은 더 이상 답변을 받을 수 없습니다. 분석 결과는 리포트에서 확인해 주세요."
    >
      <Link to={`/report/${sessionId}`} className={buttonVariants({ size: 'lg', className: 'h-10 px-4' })}>
        리포트 보기
      </Link>
    </SessionNotice>
  )
}

function SessionNotice({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section className="flex flex-col items-center gap-4 rounded-2xl border bg-card px-6 py-12 text-center">
      <Icon className="size-8 text-muted-foreground" aria-hidden="true" />
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{description}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {children}
        <HistoryLink />
      </div>
    </section>
  )
}

function NewInterviewLink() {
  return (
    <Link to="/setup" className={buttonVariants({ size: 'lg', className: 'h-10 px-4' })}>
      새 면접 시작
    </Link>
  )
}

function HistoryLink() {
  return (
    <Link to="/history" className={buttonVariants({ variant: 'outline', size: 'lg', className: 'h-10 px-4' })}>
      면접 이력 보기
    </Link>
  )
}
