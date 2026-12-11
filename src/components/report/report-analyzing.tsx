import { Link } from 'react-router'
import { BellRing, Check, Loader2 } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const STEPS = [
  { label: '답변 음성·텍스트 수집', state: 'done' },
  { label: '문항별 답변 평가', state: 'active' },
  { label: '모범 답안 및 코칭 포인트 생성', state: 'pending' },
  { label: '최종 리포트 작성', state: 'pending' },
] as const

export function ReportAnalyzing() {
  return (
    <section className="flex flex-col items-center gap-8 rounded-2xl border bg-card px-6 py-12 text-center md:py-16">
      <div className="relative flex size-20 items-center justify-center">
        <span className="absolute inset-0 animate-ping rounded-full bg-primary/10" aria-hidden="true" />
        <span className="relative flex size-16 items-center justify-center rounded-full bg-secondary">
          <Loader2 className="size-8 animate-spin text-primary" aria-hidden="true" />
        </span>
      </div>

      <div className="flex max-w-md flex-col gap-2" role="status">
        <h1 className="text-2xl font-bold tracking-tight text-balance">AI가 답변을 분석하고 있습니다</h1>
        <p className="leading-relaxed text-pretty text-muted-foreground">
          분석에는 보통 1~3분 정도 소요됩니다. 페이지를 떠나도 괜찮아요. 리포트가 완성되면 실시간 알림으로 바로
          알려드릴게요.
        </p>
      </div>

      <ol className="flex w-full max-w-sm flex-col gap-3 text-left">
        {STEPS.map((step) => (
          <li key={step.label} className="flex items-center gap-3 text-sm">
            <span
              className={cn(
                'flex size-6 shrink-0 items-center justify-center rounded-full border',
                step.state === 'done' && 'border-success bg-success text-success-foreground',
                step.state === 'active' && 'border-primary text-primary',
                step.state === 'pending' && 'text-muted-foreground',
              )}
            >
              {step.state === 'done' && <Check className="size-3.5" aria-hidden="true" />}
              {step.state === 'active' && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
            </span>
            <span className={cn(step.state === 'pending' ? 'text-muted-foreground' : 'font-medium')}>{step.label}</span>
            <span className="sr-only">
              {step.state === 'done' ? '완료' : step.state === 'active' ? '진행 중' : '대기'}
            </span>
          </li>
        ))}
      </ol>

      <div className="flex flex-col items-center gap-3 sm:flex-row">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <BellRing className="size-3.5" aria-hidden="true" />
          우측 하단 SSE 테스트 버튼으로 완료 알림을 확인할 수 있어요
        </span>
        <Link to="/history" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
          내 면접 이력으로 이동
        </Link>
      </div>
    </section>
  )
}
