import { Link } from 'react-router'
import { PlayCircle } from 'lucide-react'
import { FullPageLoading } from '@/components/require-auth'
import { ReportAnalyzing } from '@/components/report/report-analyzing'
import { ReportCompleted } from '@/components/report/report-completed'
import { ReportFailed } from '@/components/report/report-failed'
import { useReport } from '@/components/report/use-report'
import { SessionAbandoned, SessionLoadError, SessionNoAnswer } from '@/components/session-notice'
import { buttonVariants } from '@/components/ui/button'
import { useNotifications } from '@/notifications/notification-context'

/** /report/:sessionId — 세션 상태(서버 응답)에 따라 분석 대기·리포트·실패·답변 없음·중단됨 화면을 보여준다 (5-1 문서 3-4) */
export function ReportView({ sessionId }: { sessionId: number }) {
  const { view, refreshing, refreshError, refresh, reanalyzing, reanalyzeError, reanalyze } = useReport(sessionId)
  const { connection } = useNotifications()

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
      {view.kind === 'loading' && <FullPageLoading label="리포트를 불러오는 중..." />}
      {view.kind === 'error' && (
        <SessionLoadError
          title="리포트를 불러오지 못했습니다"
          error={view.error}
          retrying={refreshing}
          onRetry={refresh}
        />
      )}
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
      {view.kind === 'no-answer' && <SessionNoAnswer />}
      {view.kind === 'abandoned' && <SessionAbandoned />}
      {view.kind === 'completed' && <ReportCompleted session={view.session} report={view.report} />}
    </div>
  )
}

function ReportInProgress({ sessionId }: { sessionId: number }) {
  return (
    <section className="flex flex-col items-center gap-4 rounded-2xl border bg-card px-6 py-12 text-center">
      <PlayCircle className="size-8 text-primary" aria-hidden="true" />
      <h1 className="text-xl font-bold">아직 진행 중인 면접입니다</h1>
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
        시작 후 24시간 안에 이어할 수 있어요. 면접을 마치면 AI가 답변을 분석해 코칭 리포트를 만들어 드립니다.
      </p>
      <Link to={`/interview/${sessionId}`} className={buttonVariants({ size: 'lg', className: 'h-10 px-4' })}>
        면접 이어가기
      </Link>
    </section>
  )
}
