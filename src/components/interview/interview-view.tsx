import { useState } from 'react'
import { useNavigate } from 'react-router'
import { AlertTriangle, Loader2, RotateCcw, Timer } from 'lucide-react'
import { errorMessage, isApiError, isRetryable } from '@/api/errors'
import type { CreateSessionResponse } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { CameraFeed, MicLevelBars, MicStatus } from '@/components/media-preview'
import { AnswerPanel, type InputMode } from '@/components/interview/answer-panel'
import { QuestionCard } from '@/components/interview/question-card'
import { useInterviewLoop, type FailedStep, type InterviewPhase } from '@/components/interview/use-interview-loop'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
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

/** 음성 입력을 쓸 수 없는 STT 상태. 관리자는 텍스트 입력으로 전환하고, 일반 사용자는 타이머를 멈추고 재시도를 안내한다 */
const VOICE_BLOCKED: readonly SpeechRecognitionStatus[] = ['unsupported', 'denied', 'no-microphone', 'error']

export function InterviewView({ sessionId, handoff }: { sessionId: number; handoff: CreateSessionResponse }) {
  const loop = useInterviewLoop(sessionId, handoff)
  const { question, phase, maxQuestions } = loop
  const qaLogId = question.qaLogId
  const answering = phase.kind === 'answering'
  // 텍스트 직접 입력은 관리자의 테스트 용도다 (5-1 화면 설계서 3-3)
  const isAdmin = useAuth().user?.role === 'ROLE_ADMIN'

  const media = useMediaDevices()
  const audio = useAudioLevel(media.stream)

  const [preferredMode, setPreferredMode] = useState<InputMode>('voice')
  const speech = useSpeechRecognition({ active: answering && preferredMode === 'voice', resetKey: qaLogId })
  // 텍스트 답변은 질문마다 비운다 (qaLogId로 구분). 아직 입력하지 않았으면 음성으로 확정된 텍스트를 이어받는다
  // (음성 → 텍스트 전환·STT 오류 폴백 시 말한 내용이 사라지지 않도록)
  const [text, setText] = useState<{ key: number; value: string } | null>(null)
  const textAnswer = text !== null && text.key === qaLogId ? text.value : speech.finalText
  const voiceBlocked = VOICE_BLOCKED.includes(speech.status)
  const mode: InputMode = isAdmin && voiceBlocked ? 'text' : preferredMode
  // 일반 사용자는 음성 인식이 막힌 때부터 실제로 재개될 때까지 제한 시간과 침묵 감지를 멈춘다
  const paused = !isAdmin && (voiceBlocked || speech.resuming)
  const currentAnswer = mode === 'voice' ? speech.transcript : textAnswer

  const canFinish = answering || phase.kind === 'failed'
  // 이미 종료된 면접이면 종료 확인이 필요 없으므로 닫는다
  const [finishRequested, setFinishRequested] = useState(false)
  const finishOpen = finishRequested && phase.kind !== 'closed'
  // 빈 답변 확인은 물어본 문항(qaLogId)에 답하는 동안만 유효하다. 시간이 만료되면 저절로 닫힌다
  const [skipRequestedFor, setSkipRequestedFor] = useState<number | null>(null)
  const skipOpen = answering && skipRequestedFor === qaLogId

  const timer = useAnswerTimer({
    resetKey: qaLogId,
    limitSec: ANSWER_TIME_LIMIT_SEC,
    running: answering && !paused,
    // 제한 시간 만료: 지금까지의 답변(없으면 빈 문자열)을 제출한다
    onExpire: () => loop.submit(currentAnswer, ANSWER_TIME_LIMIT_SEC),
  })

  const silence = useSilenceDetector({
    activity: speech.transcript,
    // 확인창이 떠 있는 동안은 멈추고, 닫으면 처음부터 다시 센다 (제한 시간은 계속 흐른다)
    enabled: answering && !paused && !finishOpen && !skipOpen && mode === 'voice' && speech.transcript.trim() !== '',
    timeoutSec: SILENCE_TIMEOUT_SEC,
    onSilence: () => loop.submit(speech.transcript, timer.getElapsedSec()),
  })

  function handleSubmit() {
    if (currentAnswer.trim() === '') setSkipRequestedFor(qaLogId)
    else loop.submit(currentAnswer, timer.getElapsedSec())
  }

  // 닫히는 애니메이션 중에 눌린 확인은 무시한다 (다음 문항에 적용되지 않도록)
  function confirmSkip() {
    if (!skipOpen) return
    setSkipRequestedFor(null)
    loop.submit(currentAnswer, timer.getElapsedSec())
  }

  function confirmFinish() {
    if (!finishOpen || !canFinish) return
    setFinishRequested(false)
    loop.finish({ answerText: currentAnswer, answerTimeSec: timer.getElapsedSec() })
  }

  function retrySpeech() {
    speech.retry()
    setPreferredMode('voice')
  }

  const finishing = phase.kind === 'finishing'
  const progressIndex = question.step - 1
  const lowTime = timer.remainingSec <= LOW_TIME_SEC

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6">
      <SpeechBanner status={speech.status} isAdmin={isAdmin} onRetry={retrySpeech} />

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
        <Button variant="destructive" size="lg" onClick={() => setFinishRequested(true)} disabled={!canFinish}>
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
            modeSelectable={isAdmin}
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

      <ConfirmDialog
        open={finishOpen}
        onCancel={() => setFinishRequested(false)}
        onConfirm={confirmFinish}
        title="면접을 종료할까요?"
        description={
          loadingLabelOf(phase) ??
          '종료하면 이 면접을 이어서 진행할 수 없습니다. 작성 중인 답변은 제출되고, 답변이 하나도 없으면 리포트가 만들어지지 않습니다.'
        }
        confirmLabel="종료하기"
        confirmDisabled={!canFinish}
        destructive
      />
      <ConfirmDialog
        open={skipOpen}
        onCancel={() => setSkipRequestedFor(null)}
        onConfirm={confirmSkip}
        title="답변 없이 넘어갈까요?"
        description="이 문항은 무응답으로 제출되며 다시 답변할 수 없습니다."
        confirmLabel="넘어가기"
      />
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

const SPEECH_BANNER: Partial<Record<SpeechRecognitionStatus, { text: string; adminText: string; retry: boolean }>> = {
  unsupported: {
    text: '현재 브라우저는 음성 인식(Web Speech API)을 지원하지 않아 답변 시간을 멈췄습니다. 최신 Chrome 브라우저를 이용해 주세요.',
    adminText:
      '현재 브라우저는 음성 인식(Web Speech API)을 지원하지 않습니다. 텍스트 직접 입력 모드로 자동 전환되었습니다. 음성 답변을 원하시면 최신 Chrome 브라우저를 이용해 주세요.',
    retry: false,
  },
  denied: {
    text: '마이크(음성 인식) 권한이 차단되어 답변 시간을 멈췄습니다. 브라우저 주소창의 사이트 설정에서 마이크를 허용한 뒤 다시 시도해 주세요.',
    adminText:
      '마이크(음성 인식) 권한이 차단되어 텍스트 직접 입력 모드로 전환되었습니다. 브라우저 주소창의 사이트 설정에서 마이크를 허용한 뒤 다시 시도해 주세요.',
    retry: true,
  },
  'no-microphone': {
    text: '마이크를 사용할 수 없어 답변 시간을 멈췄습니다. 마이크 연결을 확인한 뒤 다시 시도해 주세요.',
    adminText:
      '마이크를 사용할 수 없어 텍스트 직접 입력 모드로 전환되었습니다. 마이크 연결을 확인한 뒤 다시 시도해 주세요.',
    retry: true,
  },
  error: {
    text: '음성 인식을 계속할 수 없어 답변 시간을 멈췄습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.',
    adminText:
      '음성 인식을 계속할 수 없어 텍스트 직접 입력 모드로 전환되었습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.',
    retry: true,
  },
}

function SpeechBanner({
  status,
  isAdmin,
  onRetry,
}: {
  status: SpeechRecognitionStatus
  isAdmin: boolean
  onRetry: () => void
}) {
  const banner = SPEECH_BANNER[status]
  if (!banner) return null
  return (
    <div
      role="status"
      className="flex flex-wrap items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p className="flex-1 leading-relaxed">{isAdmin ? banner.adminText : banner.text}</p>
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
    const noAnswer = phase.status === 'NO_ANSWER'
    return (
      <Alert>
        <AlertTriangle aria-hidden="true" />
        <AlertTitle>이미 종료된 면접입니다</AlertTitle>
        <AlertDescription>
          <p className="leading-relaxed">
            {noAnswer
              ? '답변이 없어 종료된 면접입니다. 분석 결과와 리포트는 만들어지지 않습니다.'
              : '이 면접은 더 이상 답변을 받을 수 없습니다. 분석 결과는 리포트에서 확인해 주세요.'}
          </p>
          <Button size="sm" className="mt-2" onClick={() => navigate(noAnswer ? '/history' : `/report/${sessionId}`)}>
            {noAnswer ? '면접 이력 보기' : '리포트 보기'}
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  if (phase.kind !== 'failed') return null

  const { error, step } = phase
  const traceId = isApiError(error) ? error.traceId : null
  return (
    <Alert variant="destructive">
      <AlertTriangle aria-hidden="true" />
      <AlertTitle>{FAILED_TITLE[step]}</AlertTitle>
      <AlertDescription>
        <p className="leading-relaxed">
          {errorMessage(error)}
          {isRetryable(error) && ' 잠시 후 다시 시도해 주세요.'}
        </p>
        {traceId && <p className="font-mono text-xs text-muted-foreground">문의 코드: {traceId}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" onClick={onRetry}>
            <RotateCcw aria-hidden="true" />
            다시 시도
          </Button>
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
