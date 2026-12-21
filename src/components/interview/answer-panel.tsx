import { ArrowRight, Keyboard, Loader2, Mic, PauseCircle, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { MAX_ANSWER_TEXT_LENGTH, SILENCE_COUNTDOWN_SEC, SILENCE_TIMEOUT_SEC } from '@/lib/interview-config'
import { cn } from '@/lib/utils'

export type InputMode = 'voice' | 'text'

type Props = {
  mode: InputMode
  /** 음성/텍스트 전환 탭을 보여줄지 (관리자 전용) */
  modeSelectable: boolean
  onModeChange: (mode: InputMode) => void
  voiceDisabled: boolean
  /** 음성 인식이 실제로 동작 중인지 */
  listening: boolean
  /** 확정된 인식 결과 */
  finalText: string
  /** 아직 확정되지 않은 중간 결과 (자막 미리보기) */
  interimText: string
  textAnswer: string
  onTextAnswerChange: (value: string) => void
  /** 침묵 자동 제출까지 남은 초. 카운트다운 중이 아니면 null */
  silenceRemaining: number | null
  onCancelSilence: () => void
  /** 답변을 받을 수 없는 상태 (제출 중·다음 질문 생성 중·오류) */
  disabled: boolean
  submitting: boolean
  isLast: boolean
  onSubmit: () => void
}

export function AnswerPanel(props: Props) {
  const { mode, modeSelectable, onModeChange, voiceDisabled, disabled, submitting, isLast, onSubmit } = props

  return (
    <div className="flex flex-col gap-4 rounded-2xl border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium">내 답변</h2>
        {modeSelectable && (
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
        )}
      </div>

      {mode === 'voice' ? <VoiceAnswer {...props} /> : <TextAnswer {...props} />}

      <div className="flex justify-end">
        <Button size="lg" className="h-10 px-4" onClick={onSubmit} disabled={disabled}>
          {submitting ? <Loader2 className="animate-spin" /> : null}
          {submitting ? '제출 중...' : isLast ? '답변 제출 후 면접 완료' : '답변 제출 후 다음 질문'}
          {!submitting && <ArrowRight data-icon="inline-end" />}
        </Button>
      </div>
    </div>
  )
}

function VoiceAnswer({ listening, finalText, interimText, silenceRemaining, onCancelSilence }: Props) {
  const counting = silenceRemaining !== null && silenceRemaining <= SILENCE_COUNTDOWN_SEC
  const empty = !finalText && !interimText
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
          {listening ? '실시간 자막 (ko-KR STT) · 듣는 중' : '실시간 자막 (ko-KR STT)'}
        </span>
        <p className="leading-relaxed" aria-live="polite" data-testid="transcript">
          {empty ? (
            <span className="text-muted-foreground">답변을 말씀해 주세요. 인식된 내용이 여기에 표시됩니다.</span>
          ) : (
            <>
              {finalText}
              {finalText && interimText ? ' ' : null}
              {interimText && <span className="text-muted-foreground">{interimText}</span>}
            </>
          )}
          {listening && !counting && !empty && (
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
              {silenceRemaining}
            </span>
          ) : (
            <PauseCircle className="size-5 text-muted-foreground" aria-hidden="true" />
          )}
          <div className="flex flex-col" role="status">
            <span className="text-sm font-medium">
              {counting ? `침묵 감지 · ${silenceRemaining}초 후 자동 제출` : '침묵 감지 자동 제출'}
            </span>
            <span className="text-xs text-muted-foreground">
              {counting
                ? '다시 말하면 자동 제출이 취소됩니다.'
                : `말을 마치고 ${SILENCE_TIMEOUT_SEC}초 동안 조용하면 답변이 자동 제출됩니다.`}
            </span>
          </div>
        </div>
        {counting && (
          <Button variant="outline" size="sm" onClick={onCancelSilence}>
            <X aria-hidden="true" />
            자동 제출 취소
          </Button>
        )}
      </div>
    </>
  )
}

function TextAnswer({ textAnswer, onTextAnswerChange, disabled }: Props) {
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
        disabled={disabled}
        maxLength={MAX_ANSWER_TEXT_LENGTH}
      />
      <span className="self-end font-mono text-xs text-muted-foreground">
        {textAnswer.length} / {MAX_ANSWER_TEXT_LENGTH}
      </span>
    </div>
  )
}
