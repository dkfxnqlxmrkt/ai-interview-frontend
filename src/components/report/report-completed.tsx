import { Link } from 'react-router'
import { CornerDownRight, Lightbulb, RotateCcw, ThumbsUp, TrendingUp } from 'lucide-react'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import type { ReportItem, ReportResponse, SessionDetailResponse } from '@/api/types'
import { formatDateTime, minutesBetween } from '@/lib/date-format'
import { CATEGORY_OPTIONS, EXPERIENCE_LABEL, OCCUPATION_LABEL } from '@/lib/interview-labels'
import { clampScore, formatScore } from '@/lib/score'
import { cn } from '@/lib/utils'

function scoreTone(score: number | null) {
  if (score === null) return 'text-muted-foreground'
  if (score >= 85) return 'text-success'
  if (score >= 70) return 'text-primary'
  return 'text-destructive'
}

function ScoreRing({ score }: { score: number }) {
  const radius = 52
  const circumference = 2 * Math.PI * radius
  return (
    <div className="relative size-36 shrink-0" role="img" aria-label={`종합 점수 ${formatScore(score)}점`}>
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
          strokeDashoffset={circumference * (1 - clampScore(score) / 100)}
          className="stroke-primary"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
        <span className="font-mono text-4xl font-medium tabular-nums">{formatScore(score)}</span>
        <span className="text-xs text-muted-foreground">/ 100점</span>
      </div>
    </div>
  )
}

export function ReportCompleted({ session, report }: { session: SessionDetailResponse; report: ReportResponse }) {
  const duration = minutesBetween(session.createdAt, session.finishedAt)
  const items = [...report.items].sort((a, b) => a.step - b.step)
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant="secondary">{OCCUPATION_LABEL[session.occupation] ?? session.occupation}</Badge>
          <Badge variant="outline">{EXPERIENCE_LABEL[session.experience] ?? session.experience}</Badge>
          <span>
            {formatDateTime(session.createdAt)}
            {duration !== null && ` · 소요 시간 ${duration}분`}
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
          <ScoreRing score={report.totalScore} />
          <span className="text-sm font-medium">종합 점수</span>
        </div>
        <div className="flex flex-col gap-5">
          <ul className="grid gap-3 sm:grid-cols-2" aria-label="범주별 점수">
            {CATEGORY_OPTIONS.map(({ key, label }) => {
              const score = report.categoryScores?.[key] ?? null
              return (
                <li key={key} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span>{label}</span>
                    <span className="font-mono font-medium tabular-nums">{formatScore(score)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted" role="presentation">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${score === null ? 0 : clampScore(score)}%` }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="flex flex-col gap-1.5">
            <h3 className="text-xs font-medium text-muted-foreground">AI 총평</h3>
            <p className="rounded-xl bg-muted p-4 text-sm leading-relaxed whitespace-pre-line">
              {report.overallFeedback}
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <PointList
          id="strengths-title"
          title="잘한 점"
          icon={<ThumbsUp className="size-4 text-success" aria-hidden="true" />}
          dotClassName="bg-success"
          points={report.strengths ?? []}
        />
        <PointList
          id="improve-title"
          title="보완할 점"
          icon={<TrendingUp className="size-4 text-primary" aria-hidden="true" />}
          dotClassName="bg-primary"
          points={report.weaknesses ?? []}
        />
      </div>

      <section aria-labelledby="questions-title" className="flex flex-col gap-3">
        <h2 id="questions-title" className="text-lg font-bold">
          문항별 피드백
        </h2>
        {items.length === 0 ? (
          <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">문항 정보가 없습니다.</p>
        ) : (
          <Accordion defaultValue={[items[0].step]} className="rounded-2xl border bg-card">
            {items.map((item) => (
              <QuestionFeedback key={item.step} item={item} />
            ))}
          </Accordion>
        )}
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

function PointList({
  id,
  title,
  icon,
  dotClassName,
  points,
}: {
  id: string
  title: string
  icon: React.ReactNode
  dotClassName: string
  points: string[]
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-2xl border bg-card p-5">
      <h2 id={id} className="flex items-center gap-2 font-bold">
        {icon}
        {title}
      </h2>
      {points.length === 0 ? (
        <p className="text-sm text-muted-foreground">해당 내용이 없습니다.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {points.map((point, i) => (
            <li key={i} className="flex gap-2 text-sm leading-relaxed">
              <span className={cn('mt-2 size-1.5 shrink-0 rounded-full', dotClassName)} aria-hidden="true" />
              {point}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function QuestionFeedback({ item }: { item: ReportItem }) {
  const skipped = item.analysisStatus === 'SKIPPED'
  const answer = item.answerText?.trim() ? item.answerText : null
  return (
    <AccordionItem value={item.step} className="px-4 md:px-5" data-testid="report-question">
      <AccordionTrigger className="py-4 hover:no-underline">
        <span className="flex flex-1 items-start gap-3 text-left">
          <span className="mt-0.5 font-mono text-sm text-muted-foreground">Q{item.step}</span>
          <span className="flex flex-1 flex-col gap-1.5">
            {item.questionType === 'FOLLOW_UP' && (
              <Badge className="gap-1">
                <CornerDownRight aria-hidden="true" />
                꼬리 질문
              </Badge>
            )}
            <span className="leading-relaxed font-medium">{item.questionText}</span>
          </span>
          <span className={cn('font-mono text-lg font-medium tabular-nums', scoreTone(item.score))}>
            {formatScore(item.score)}
            <span className="sr-only">{item.score === null ? '점수 없음' : '점'}</span>
          </span>
        </span>
      </AccordionTrigger>
      <AccordionContent className="flex flex-col gap-4 pb-5 md:pl-8">
        <div className="flex flex-col gap-1.5">
          <h3 className="text-xs font-medium text-muted-foreground">내 답변</h3>
          <p className="rounded-xl bg-muted p-3.5 text-sm leading-relaxed whitespace-pre-line">
            {skipped ? '답변하지 않고 종료한 문항입니다.' : (answer ?? '무응답')}
          </p>
        </div>
        {!skipped && (
          <div className="flex flex-col gap-1.5">
            <h3 className="text-xs font-medium text-muted-foreground">AI 피드백</h3>
            <p className="text-sm leading-relaxed whitespace-pre-line">
              {item.aiFeedback ?? '이 문항은 채점 결과가 없습니다.'}
            </p>
          </div>
        )}
        {item.idealAnswerSummary && (
          <div className="flex flex-col gap-2 rounded-xl border border-primary/20 bg-secondary p-3.5">
            <h3 className="flex items-center gap-1.5 text-sm font-medium text-secondary-foreground">
              <Lightbulb className="size-4" aria-hidden="true" />
              모범 답안 요약
            </h3>
            <p className="text-sm leading-relaxed whitespace-pre-line">{item.idealAnswerSummary}</p>
          </div>
        )}
      </AccordionContent>
    </AccordionItem>
  )
}
