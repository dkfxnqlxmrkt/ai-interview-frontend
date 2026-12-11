import { ArrowRight, Keyboard, Loader2, Mic, PauseCircle, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

export type InputMode = 'voice' | 'text'

type Props = {
  mode: InputMode
  onModeChange: (mode: InputMode) => void
  voiceDisabled: boolean
  listening: boolean
  transcript: string
  textAnswer: string
  onTextAnswerChange: (value: string) => void
  silence: number | null
  silenceSeconds: number
  onSimulateSilence: () => void
  onCancelSilence: () => void
  loading: boolean
  isLast: boolean
  onSubmit: () => void
}

export function AnswerPanel(props: Props) {
  const { mode, onModeChange, voiceDisabled, loading, isLast, onSubmit } = props

  return (
    <div className="flex flex-col gap-4 rounded-2xl border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium">내 답변</h2>
        <Tabs value={mode} onValueChange={(v) => onModeChange(v as InputMode)}>
          <TabsList>
            <TabsTrigger value="voice" disabled={voiceDisabled}>
              <Mic aria-hidden="true" />
              음성 입력
            </TabsTrigger>
            <TabsTrigger value="text">
              <Keyboard aria-hidden="true" />
              텍스트 직접 입력
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {mode === 'voice' ? <VoiceAnswer {...props} /> : <TextAnswer {...props} />}

      <div className="flex justify-end">
        <Button size="lg" className="h-10 px-4" onClick={onSubmit} disabled={loading}>
          {loading ? <Loader2 className="animate-spin" /> : null}
          {loading ? '제출 중...' : isLast ? '답변 제출 후 면접 완료' : '답변 제출 후 다음 질문'}
          {!loading && <ArrowRight data-icon="inline-end" />}
        </Button>
      </div>
    </div>
  )
}

function VoiceAnswer({
  listening,
  transcript,
  silence,
  silenceSeconds,
  onSimulateSilence,
  onCancelSilence,
  loading,
}: Props) {
  const counting = silence !== null
  return (
    <>
      <div className="flex min-h-32 flex-col gap-2 rounded-xl bg-muted p-4">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <span
            className={cn(
              'size-1.5 rounded-full',
              listening && !counting ? 'animate-pulse bg-destructive' : 'bg-muted-foreground/40',
            )}
            aria-hidden="true"
          />
          실시간 자막 (ko-KR STT)
        </span>
        <p className="leading-relaxed" aria-live="polite">
          {transcript || (
            <span className="text-muted-foreground">답변을 말씀해 주세요. 인식된 내용이 여기에 표시됩니다.</span>
          )}
          {listening && !counting && transcript && (
            <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-primary align-middle" aria-hidden="true" />
          )}
        </p>
      </div>

      <div
        className={cn(
          'flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2.5',
          counting ? 'border-primary/40 bg-secondary' : 'border-dashed',
        )}
      >
        <div className="flex flex-1 items-center gap-2.5">
          {counting ? (
            <span className="flex size-8 items-center justify-center rounded-full bg-primary font-mono text-sm font-medium text-primary-foreground">
              {silence}
            </span>
          ) : (
            <PauseCircle className="size-5 text-muted-foreground" aria-hidden="true" />
          )}
          <div className="flex flex-col" role="status">
            <span className="text-sm font-medium">
              {counting ? `침묵 감지 · ${silence}초 후 자동 제출` : '침묵 감지 자동 제출'}
            </span>
            <span className="text-xs text-muted-foreground">
              {counting
                ? '다시 말하면 자동 제출이 취소됩니다.'
                : `${silenceSeconds}~4초간 말이 없으면 답변이 자동 제출됩니다.`}
            </span>
          </div>
        </div>
        {counting ? (
          <Button variant="outline" size="sm" onClick={onCancelSilence}>
            <X aria-hidden="true" />
            취소
          </Button>
        ) : (
          <Button variant="outline" size="sm" onClick={onSimulateSilence} disabled={loading}>
            침묵 감지 시뮬레이션
          </Button>
        )}
      </div>
    </>
  )
}

function TextAnswer({ textAnswer, onTextAnswerChange, loading }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="text-answer" className="sr-only">
        답변 직접 입력
      </label>
      <Textarea
        id="text-answer"
        value={textAnswer}
        onChange={(e) => onTextAnswerChange(e.target.value)}
        placeholder="답변을 직접 입력해 주세요."
        className="min-h-36 resize-none leading-relaxed"
        disabled={loading}
        maxLength={1000}
      />
      <span className="self-end font-mono text-xs text-muted-foreground">{textAnswer.length} / 1000</span>
    </div>
  )
}
