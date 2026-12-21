import { Link } from 'react-router'
import { CircleAlert, CircleSlash, PlayCircle } from 'lucide-react'
import { errorMessage, hasErrorCode, isApiError } from '@/api/errors'
import { FullPageLoading } from '@/components/require-auth'
import { ReportAnalyzing } from '@/components/report/report-analyzing'
import { ReportCompleted } from '@/components/report/report-completed'
import { ReportFailed } from '@/components/report/report-failed'
import { useReport } from '@/components/report/use-report'
import { Button, buttonVariants } from '@/components/ui/button'
import { useNotifications } from '@/notifications/notification-context'

/** /report/:sessionId — 세션 상태(서버 응답)에 따라 분석 대기·리포트·실패·답변 없음 화면을 보여준다 (5-1 문서 3-4) */
export function ReportView({ sessionId }: { sessionId: number }) {
  const { view, refreshing, refreshError, refresh, reanalyzing, reanalyzeError, reanalyze } = useReport(sessionId)
  const { connection } = useNotifications()

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
      {view.kind === 'loading' && <FullPageLoading label="리포트를 불러오는 중..." />}
      {view.kind === 'error' && <ReportLoadError error={view.error} retrying={refreshing} onRetry={refresh} />}
      {view.kind === 'in-progress' && <ReportInProgress sessionId={sessionId} />}
      {view.kind === 'analyzing' && (
        <ReportAnalyzing
          connection={connection}
          refreshing={refreshing}
          refreshError={refreshError}
          onRefresh={refresh}
        />
      )}
      {view.kind === 'failed' && <ReportFailed pending={reanalyzing} error={reanalyzeError} onRetry={reanalyze} />}
      {view.kind === 'no-answer' && <ReportNoAnswer />}
      {view.kind === 'completed' && <ReportCompleted session={view.session} report={view.report} />}
    </div>
  )
}

function ReportLoadError({ error, retrying, onRetry }: { error: unknown; retrying: boolean; onRetry: () => void }) {
  const notFound = hasErrorCode(error, 'SESSION_NOT_FOUND', 'NOT_FOUND')
  const traceId = isApiError(error) ? error.traceId : null
  return (
    <section
      className="flex flex-col items-center gap-4 rounded-2xl border bg-card px-6 py-12 text-center"
      role="alert"
    >
      <CircleAlert className="size-8 text-destructive" aria-hidden="true" />
      <h1 className="text-xl font-bold">
        {notFound ? '면접 기록을 찾을 수 없습니다' : '리포트를 불러오지 못했습니다'}
      </h1>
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
        <Link to="/history" className={buttonVariants({ variant: 'outline', size: 'lg', className: 'h-10 px-4' })}>
          면접 이력 보기
        </Link>
      </div>
    </section>
  )
}

/** 내용이 있는 답변 없이 끝난 면접. 최종 상태라 재분석·분석 대기가 없다 */
function ReportNoAnswer() {
  return (
    <section className="flex flex-col items-center gap-4 rounded-2xl border bg-card px-6 py-12 text-center">
      <CircleSlash className="size-8 text-muted-foreground" aria-hidden="true" />
      <h1 className="text-xl font-bold">답변이 없어 종료됨</h1>
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
        모든 문항이 비어 있어 리포트를 만들지 않았습니다. 새 면접을 시작해 답변해 보세요.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link to="/setup" className={buttonVariants({ size: 'lg', className: 'h-10 px-4' })}>
          새 면접 시작
        </Link>
        <Link to="/history" className={buttonVariants({ variant: 'outline', size: 'lg', className: 'h-10 px-4' })}>
          면접 이력 보기
        </Link>
      </div>
    </section>
  )
}

function ReportInProgress({ sessionId }: { sessionId: number }) {
  return (
    <section className="flex flex-col items-center gap-4 rounded-2xl border bg-card px-6 py-12 text-center">
      <PlayCircle className="size-8 text-primary" aria-hidden="true" />
      <h1 className="text-xl font-bold">아직 진행 중인 면접입니다</h1>
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
        면접을 마치면 AI가 답변을 분석해 코칭 리포트를 만들어 드립니다.
      </p>
      <Link to={`/interview/${sessionId}`} className={buttonVariants({ size: 'lg', className: 'h-10 px-4' })}>
        면접 이어가기
      </Link>
    </section>
  )
}
