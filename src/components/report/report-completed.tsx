import { Link } from 'react-router'
import { CornerDownRight, Lightbulb, RotateCcw, ThumbsUp, TrendingUp } from 'lucide-react'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { CAREER_LABEL, REPORT } from '@/lib/mock-data'
import { cn } from '@/lib/utils'

function scoreTone(score: number) {
  if (score >= 85) return 'text-success'
  if (score >= 70) return 'text-primary'
  return 'text-destructive'
}

function ScoreRing({ score }: { score: number }) {
  const radius = 52
  const circumference = 2 * Math.PI * radius
  return (
    <div className="relative size-36 shrink-0">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={radius} fill="none" strokeWidth="10" className="stroke-muted" />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - score / 100)}
          className="stroke-primary"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-4xl font-medium tabular-nums">{score}</span>
        <span className="text-xs text-muted-foreground">/ 100점</span>
      </div>
    </div>
  )
}

export function ReportCompleted() {
  const r = REPORT
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant="secondary">{r.role}</Badge>
          <Badge variant="outline">{CAREER_LABEL[r.career]}</Badge>
          <span>
            {r.date} · 소요 시간 {r.duration}
          </span>
        </div>
        <h1 className="mt-2 text-2xl font-bold tracking-tight md:text-3xl">면접 결과 코칭 리포트</h1>
      </header>

      <section
        aria-labelledby="overview-title"
        className="grid gap-6 rounded-2xl border bg-card p-5 md:grid-cols-[auto_1fr] md:p-6"
      >
        <h2 id="overview-title" className="sr-only">
          종합 평가
        </h2>
        <div className="flex flex-col items-center gap-2">
          <ScoreRing score={r.totalScore} />
          <span className="text-sm font-medium">종합 점수</span>
        </div>
        <div className="flex flex-col gap-5">
          <ul className="grid gap-3 sm:grid-cols-2">
            {r.categories.map((c) => (
              <li key={c.label} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span>{c.label}</span>
                  <span className="font-mono font-medium tabular-nums">{c.score}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted" role="presentation">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${c.score}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="rounded-xl bg-muted p-4 text-sm leading-relaxed">{r.summary}</p>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section aria-labelledby="strengths-title" className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
          <h2 id="strengths-title" className="flex items-center gap-2 font-bold">
            <ThumbsUp className="size-4 text-success" aria-hidden="true" />
            잘한 점
          </h2>
          <ul className="flex flex-col gap-2.5">
            {r.strengths.map((s) => (
              <li key={s} className="flex gap-2 text-sm leading-relaxed">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-success" aria-hidden="true" />
                {s}
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="improve-title" className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
          <h2 id="improve-title" className="flex items-center gap-2 font-bold">
            <TrendingUp className="size-4 text-primary" aria-hidden="true" />
            보완할 점
          </h2>
          <ul className="flex flex-col gap-2.5">
            {r.improvements.map((s) => (
              <li key={s} className="flex gap-2 text-sm leading-relaxed">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                {s}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-labelledby="questions-title" className="flex flex-col gap-3">
        <h2 id="questions-title" className="text-lg font-bold">
          문항별 피드백
        </h2>
        <Accordion defaultValue={[0]} className="rounded-2xl border bg-card">
          {r.questions.map((q, i) => (
            <AccordionItem key={q.question} value={i} className="px-4 md:px-5">
              <AccordionTrigger className="py-4 hover:no-underline">
                <span className="flex flex-1 items-start gap-3 text-left">
                  <span className="mt-0.5 font-mono text-sm text-muted-foreground">Q{i + 1}</span>
                  <span className="flex flex-1 flex-col gap-1.5">
                    {q.isFollowUp && (
                      <Badge className="gap-1">
                        <CornerDownRight aria-hidden="true" />
                        꼬리 질문
                      </Badge>
                    )}
                    <span className="leading-relaxed font-medium">{q.question}</span>
                  </span>
                  <span className={cn('font-mono text-lg font-medium tabular-nums', scoreTone(q.score))}>
                    {q.score}
                    <span className="sr-only">점</span>
                  </span>
                </span>
              </AccordionTrigger>
              <AccordionContent className="flex flex-col gap-4 pb-5 md:pl-8">
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-xs font-medium text-muted-foreground">내 답변</h3>
                  <p className="rounded-xl bg-muted p-3.5 text-sm leading-relaxed">{q.answer}</p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-xs font-medium text-muted-foreground">AI 피드백</h3>
                  <p className="text-sm leading-relaxed">{q.feedback}</p>
                </div>
                <div className="flex flex-col gap-2 rounded-xl border border-primary/20 bg-secondary p-3.5">
                  <h3 className="flex items-center gap-1.5 text-sm font-medium text-secondary-foreground">
                    <Lightbulb className="size-4" aria-hidden="true" />
                    모범 답안 핵심 포인트
                  </h3>
                  <ul className="flex flex-col gap-1.5">
                    {q.keyPoints.map((p) => (
                      <li key={p} className="flex gap-2 text-sm leading-relaxed">
                        <span className="font-mono text-secondary-foreground" aria-hidden="true">
                          ✓
                        </span>
                        {p}
                      </li>
                    ))}
                  </ul>
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Link to="/history" className={buttonVariants({ variant: 'outline', size: 'lg', className: 'h-10 px-4' })}>
          면접 이력 보기
        </Link>
        <Link to="/setup" className={buttonVariants({ size: 'lg', className: 'h-10 px-4' })}>
          <RotateCcw aria-hidden="true" />
          다시 면접 보기
        </Link>
      </div>
    </div>
  )
}
