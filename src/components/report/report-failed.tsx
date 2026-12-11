import { Link } from 'react-router'
import { CircleAlert, Loader2, RotateCcw } from 'lucide-react'
import { errorMessage, isApiError } from '@/api/errors'
import { Button, buttonVariants } from '@/components/ui/button'

export function ReportFailed({ pending, error, onRetry }: { pending: boolean; error: unknown; onRetry: () => void }) {
  const traceId = isApiError(error) ? error.traceId : null
  return (
    <section className="flex flex-col items-center gap-6 rounded-2xl border border-destructive/30 bg-card px-6 py-12 text-center md:py-16">
      <span className="flex size-16 items-center justify-center rounded-full bg-destructive/10">
        <CircleAlert className="size-8 text-destructive" aria-hidden="true" />
      </span>
      <div className="flex max-w-md flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-balance">리포트 생성에 실패했습니다</h1>
        <p className="leading-relaxed text-pretty text-muted-foreground">
          AI 분석 중 문제가 발생했거나 분석이 제한 시간 안에 끝나지 않았습니다. 면접 답변은 안전하게 저장되어 있으니,
          다시 분석을 요청해 주세요.
        </p>
      </div>
      {error !== null && (
        <div className="flex max-w-md flex-col gap-1 text-sm text-destructive" role="alert">
          <p>재분석 요청에 실패했습니다. {errorMessage(error)}</p>
          {traceId && <p className="font-mono text-xs text-muted-foreground">추적 ID: {traceId}</p>}
        </div>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button size="lg" className="h-10 px-4" onClick={onRetry} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
          다시 분석 요청하기
        </Button>
        <Link to="/history" className={buttonVariants({ variant: 'outline', size: 'lg', className: 'h-10 px-4' })}>
          면접 이력 보기
        </Link>
      </div>
    </section>
  )
}
