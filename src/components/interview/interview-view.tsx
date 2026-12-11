import { useState } from 'react'
import { useNavigate } from 'react-router'
import { AlertTriangle, Loader2, RotateCcw, Timer } from 'lucide-react'
import { errorMessage, hasErrorCode, isApiError, isRetryable } from '@/api/errors'
import type { CreateSessionResponse } from '@/api/types'
import { CameraFeed, MicLevelBars, MicStatus } from '@/components/media-preview'
import { AnswerPanel, type InputMode } from '@/components/interview/answer-panel'
import { QuestionCard } from '@/components/interview/question-card'
import { useInterviewLoop, type FailedStep, type InterviewPhase } from '@/components/interview/use-interview-loop'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { useAnswerTimer } from '@/hooks/use-answer-timer'
import { useAudioLevel } from '@/hooks/use-audio-level'
import { useMediaDevices } from '@/hooks/use-media-devices'
import { useSilenceDetector } from '@/hooks/use-silence-detector'
import { useSpeechRecognition, type SpeechRecognitionStatus } from '@/hooks/use-speech-recognition'
import { ANSWER_TIME_LIMIT_SEC, SILENCE_TIMEOUT_SEC } from '@/lib/interview-config'
import { cn } from '@/lib/utils'

/** 남은 시간이 이 값(초) 이하이면 타이머를 빨간색으로 */
const LOW_TIME_SEC = 15

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** 음성 입력을 쓸 수 없는 STT 상태 → 텍스트 입력 폴백 */
const VOICE_BLOCKED: readonly SpeechRecognitionStatus[] = ['unsupported', 'denied', 'no-microphone', 'error']

export function InterviewView({ sessionId, handoff }: { sessionId: number; handoff: CreateSessionResponse }) {
  const loop = useInterviewLoop(sessionId, handoff)
  const { question, phase, maxQuestions } = loop
  const qaLogId = question.qaLogId
  const answering = phase.kind === 'answering'

  const media = useMediaDevices()
  const audio = useAudioLevel(media.stream)

  const [preferredMode, setPreferredMode] = useState<InputMode>('voice')
  const speech = useSpeechRecognition({ active: answering && preferredMode === 'voice', resetKey: qaLogId })
  // 텍스트 답변은 질문마다 비운다 (qaLogId로 구분). 아직 입력하지 않았으면 음성으로 확정된 텍스트를 이어받는다
  // (음성 → 텍스트 전환·STT 오류 폴백 시 말한 내용이 사라지지 않도록)
  const [text, setText] = useState<{ key: number; value: string } | null>(null)
  const textAnswer = text !== null && text.key === qaLogId ? text.value : speech.finalText
  const voiceBlocked = VOICE_BLOCKED.includes(speech.status)
  const mode: InputMode = voiceBlocked ? 'text' : preferredMode
  const currentAnswer = mode === 'voice' ? speech.transcript : textAnswer

  const timer = useAnswerTimer({
    resetKey: qaLogId,
    limitSec: ANSWER_TIME_LIMIT_SEC,
    running: answering,
    // 제한 시간 만료: 지금까지의 답변(없으면 빈 문자열)을 제출한다
    onExpire: () => loop.submit(currentAnswer, ANSWER_TIME_LIMIT_SEC),
  })

  const silence = useSilenceDetector({
    activity: speech.transcript,
    enabled: answering && mode === 'voice' && speech.transcript.trim() !== '',
    timeoutSec: SILENCE_TIMEOUT_SEC,
    onSilence: () => loop.submit(speech.transcript, timer.getElapsedSec()),
  })

  function handleSubmit() {
    loop.submit(currentAnswer, timer.getElapsedSec())
  }

  function handleFinish() {
    loop.finish({ answerText: currentAnswer, answerTimeSec: timer.getElapsedSec() })
  }

  function retrySpeech() {
    speech.retry()
    setPreferredMode('voice')
  }

  const canFinish = answering || phase.kind === 'failed'
  const finishing = phase.kind === 'finishing'
  const progressIndex = question.step - 1
  const lowTime = timer.remainingSec <= LOW_TIME_SEC

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6">
      <SpeechBanner status={speech.status} onRetry={retrySpeech} />

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="font-mono text-lg font-medium" aria-label={`${maxQuestions}문항 중 ${question.step}번째`}>
            Q{question.step}
            <span className="text-muted-foreground"> / {maxQuestions}</span>
          </span>
          <ol className="hidden items-center gap-1 sm:flex" aria-label="진행 단계">
            {Array.from({ length: maxQuestions }, (_, i) => (
              <li
                key={i}
                aria-current={i === progressIndex ? 'step' : undefined}
                className={cn(
                  'h-1.5 w-8 rounded-full',
                  i < progressIndex ? 'bg-primary' : i === progressIndex ? 'bg-primary/50' : 'bg-muted',
                )}
              >
                <span className="sr-only">
                  {i + 1}번 문항 {i < progressIndex ? '완료' : i === progressIndex ? '진행 중' : '대기'}
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div
          className={cn(
            'ml-auto flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-lg font-medium tabular-nums',
            lowTime ? 'bg-destructive/10 text-destructive' : 'bg-muted',
          )}
          aria-label={`남은 시간 ${timer.remainingSec}초`}
        >
          <Timer className="size-4" aria-hidden="true" />
          {formatTime(timer.remainingSec)}
        </div>
        <Button variant="destructive" size="lg" onClick={handleFinish} disabled={!canFinish}>
          {finishing && <Loader2 className="animate-spin" />}
          면접 종료
        </Button>
      </div>

      <PhaseAlert
        sessionId={sessionId}
        phase={phase}
        canDismiss={loop.canDismiss}
        onRetry={loop.retry}
        onDismiss={loop.dismiss}
      />

      <div className="grid gap-4 lg:grid-cols-5">
        <section aria-label="내 카메라" className="flex flex-col gap-3 lg:col-span-2">
          <CameraFeed stream={media.hasVideo ? media.stream : null} />
          <div className="flex flex-col gap-2 rounded-xl border bg-card p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">마이크</span>
              <MicStatus active={media.hasAudio} />
            </div>
            <MicLevelBars levels={audio.levels} active={media.hasAudio && answering} className="h-6" />
          </div>
          <p className="rounded-xl bg-muted px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
            실전 모드에서는 면접 중 점수와 피드백이 표시되지 않습니다. 모든 문항이 끝나면 AI가 답변을 분석해 리포트를
            제공합니다.
          </p>
        </section>

        <section aria-label="면접 질문과 답변" className="flex flex-col gap-4 lg:col-span-3">
          <QuestionCard
            question={question}
            loadingLabel={loadingLabelOf(phase)}
            timeRatio={timer.remainingSec / ANSWER_TIME_LIMIT_SEC}
          />
          <AnswerPanel
            mode={mode}
            onModeChange={setPreferredMode}
            voiceDisabled={voiceBlocked}
            listening={speech.status === 'listening'}
            finalText={speech.finalText}
            interimText={speech.interimText}
            textAnswer={textAnswer}
            onTextAnswerChange={(value) => setText({ key: qaLogId, value })}
            silenceRemaining={silence.remainingSec}
            onCancelSilence={silence.cancel}
            disabled={!answering}
            submitting={phase.kind === 'submitting'}
            isLast={loop.isLast}
            onSubmit={handleSubmit}
          />
        </section>
      </div>
    </div>
  )
}

function loadingLabelOf(phase: InterviewPhase): string | null {
  switch (phase.kind) {
    case 'submitting':
      return '답변을 제출하는 중...'
    case 'loading-next':
      return '다음 질문 생성 중...'
    case 'finishing':
      return '면접을 마무리하는 중...'
    default:
      return null
  }
}

const SPEECH_BANNER: Partial<Record<SpeechRecognitionStatus, { text: string; retry: boolean }>> = {
  unsupported: {
    text: '현재 브라우저는 음성 인식(Web Speech API)을 지원하지 않습니다. 텍스트 직접 입력 모드로 자동 전환되었습니다. 음성 답변을 원하시면 최신 Chrome 브라우저를 이용해 주세요.',
    retry: false,
  },
  denied: {
    text: '마이크(음성 인식) 권한이 차단되어 텍스트 직접 입력 모드로 전환되었습니다. 브라우저 주소창의 사이트 설정에서 마이크를 허용한 뒤 다시 시도해 주세요.',
    retry: true,
  },
  'no-microphone': {
    text: '마이크를 사용할 수 없어 텍스트 직접 입력 모드로 전환되었습니다. 마이크 연결을 확인한 뒤 다시 시도해 주세요.',
    retry: true,
  },
  error: {
    text: '음성 인식을 계속할 수 없어 텍스트 직접 입력 모드로 전환되었습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.',
    retry: true,
  },
}

function SpeechBanner({ status, onRetry }: { status: SpeechRecognitionStatus; onRetry: () => void }) {
  const banner = SPEECH_BANNER[status]
  if (!banner) return null
  return (
    <div
      role="status"
      className="flex flex-wrap items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p className="flex-1 leading-relaxed">{banner.text}</p>
      {banner.retry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RotateCcw aria-hidden="true" />
          음성 인식 다시 시도
        </Button>
      )}
    </div>
  )
}

const FAILED_TITLE: Record<FailedStep, string> = {
  submit: '답변을 제출하지 못했습니다',
  next: '다음 질문을 불러오지 못했습니다',
  finish: '면접을 종료하지 못했습니다',
}

function PhaseAlert({
  sessionId,
  phase,
  canDismiss,
  onRetry,
  onDismiss,
}: {
  sessionId: number
  phase: InterviewPhase
  canDismiss: boolean
  onRetry: () => void
  onDismiss: () => void
}) {
  const navigate = useNavigate()

  if (phase.kind === 'closed') {
    return (
      <Alert>
        <AlertTriangle aria-hidden="true" />
        <AlertTitle>이미 종료된 면접입니다</AlertTitle>
        <AlertDescription>
          <p className="leading-relaxed">
            이 면접은 더 이상 답변을 받을 수 없습니다. 분석 결과는 리포트에서 확인해 주세요.
          </p>
          <Button size="sm" className="mt-2" onClick={() => navigate(`/report/${sessionId}?status=${phase.status}`)}>
            리포트 보기
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  if (phase.kind !== 'failed') return null

  const { error, step } = phase
  // 답변 0개로 종료(NO_ANSWER_SUBMITTED)는 다시 보내도 같은 결과이므로 재시도 대신 답변으로 돌아가게 한다
  const showRetry = !hasErrorCode(error, 'NO_ANSWER_SUBMITTED')
  const traceId = isApiError(error) ? error.traceId : null
  return (
    <Alert variant="destructive">
      <AlertTriangle aria-hidden="true" />
      <AlertTitle>{FAILED_TITLE[step]}</AlertTitle>
      <AlertDescription>
        <p className="leading-relaxed">
          {hasErrorCode(error, 'NO_ANSWER_SUBMITTED')
            ? '최소 1개 문항에 답변한 뒤 면접을 종료할 수 있습니다.'
            : errorMessage(error)}
          {isRetryable(error) && ' 잠시 후 다시 시도해 주세요.'}
        </p>
        {traceId && <p className="font-mono text-xs text-muted-foreground">문의 코드: {traceId}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          {showRetry && (
            <Button size="sm" onClick={onRetry}>
              <RotateCcw aria-hidden="true" />
              다시 시도
            </Button>
          )}
          {canDismiss && (
            <Button size="sm" variant="outline" onClick={onDismiss}>
              답변 계속하기
            </Button>
          )}
        </div>
      </AlertDescription>
    </Alert>
  )
}
