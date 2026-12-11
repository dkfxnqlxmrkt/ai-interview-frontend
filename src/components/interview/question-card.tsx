import { Bot, CornerDownRight, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { InterviewQuestion } from '@/lib/mock-data'
import { cn } from '@/lib/utils'

export function QuestionCard({
  question,
  index,
  loading,
  timeRatio,
}: {
  question: InterviewQuestion
  index: number
  loading: boolean
  timeRatio: number
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border bg-card">
      <div className="h-1 bg-muted" aria-hidden="true">
        <div
          className={cn(
            'h-full transition-[width] duration-1000 ease-linear',
            timeRatio <= 1 / 6 ? 'bg-destructive' : 'bg-primary',
          )}
          style={{ width: `${loading ? 100 : timeRatio * 100}%` }}
        />
      </div>

      <div className="flex flex-col gap-4 p-5 md:p-6" aria-live="polite">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
            <Bot className="size-4" aria-hidden="true" />
          </span>
          <span className="text-sm font-medium">AI 면접관</span>
          {!loading &&
            (question.isFollowUp ? (
              <Badge className="gap-1">
                <CornerDownRight aria-hidden="true" />
                꼬리 질문
              </Badge>
            ) : (
              <Badge variant="secondary">일반 질문 {index + 1}</Badge>
            ))}
        </div>

        {loading ? (
          <div className="flex min-h-20 items-center gap-2.5 text-muted-foreground">
            <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
            <span>다음 질문 생성 중...</span>
          </div>
        ) : (
          <p className="min-h-20 text-lg leading-relaxed font-medium text-pretty md:text-xl">{question.text}</p>
        )}
      </div>
    </div>
  )
}
