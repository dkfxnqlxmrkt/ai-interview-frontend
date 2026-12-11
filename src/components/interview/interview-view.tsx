import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { AlertTriangle, Loader2, Timer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CameraFeed, MicLevelBars, MicStatus } from '@/components/media-preview'
import { SegmentedControl, TestControlBar } from '@/components/test-controls'
import { AnswerPanel, type InputMode } from '@/components/interview/answer-panel'
import { QuestionCard } from '@/components/interview/question-card'
import type { CreateSessionResponse } from '@/api/types'
import { useMockMicLevel } from '@/components/interview/use-mock-mic-level'
import { INTERVIEW_QUESTIONS, type InterviewQuestion } from '@/lib/mock-data'
import { cn } from '@/lib/utils'

const TIME_LIMIT = 90
const SILENCE_SECONDS = 3

type SttSupport = 'supported' | 'unsupported'

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/**
 * 화면에 보여줄 질문. 첫 질문은 세션 생성 응답(handoff)을 쓰고, 그 뒤는 v0 데모 질문을 쓴다.
 * 답변 제출·다음 질문 API 연동은 AIS-25에서 한다.
 */
function questionAt(index: number, handoff: CreateSessionResponse | null): InterviewQuestion {
  const demo = INTERVIEW_QUESTIONS[index % INTERVIEW_QUESTIONS.length]
  if (index === 0 && handoff) {
    return {
      id: handoff.question.qaLogId,
      text: handoff.question.questionText,
      isFollowUp: handoff.question.questionType === 'FOLLOW_UP',
      // v0 자막 시뮬레이션용 문장 (AIS-25에서 실제 STT로 교체)
      sampleAnswer: demo.sampleAnswer,
    }
  }
  return demo
}

export function InterviewView({
  sessionId,
  handoff,
}: {
  sessionId: number
  /** 세션 생성 응답. 없으면(새 탭 등) v0 데모 흐름 */
  handoff: CreateSessionResponse | null
}) {
  const navigate = useNavigate()
  const reportPath = `/report/${sessionId}?status=ANALYZING`
  const [qIndex, setQIndex] = useState(0)
  const [timeLeft, setTimeLeft] = useState(TIME_LIMIT)
  const [stt, setStt] = useState<SttSupport>('supported')
  const [mode, setMode] = useState<InputMode>('voice')
  const [revealed, setRevealed] = useState(0)
  const [textAnswer, setTextAnswer] = useState('')
  const [silence, setSilence] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [ending, setEnding] = useState(false)

  const question = questionAt(qIndex, handoff)
  // 문항 수는 서버 응답(maxQuestions) 기준. handoff가 없을 때만 데모 질문 수를 쓴다.
  const total = handoff?.maxQuestions ?? INTERVIEW_QUESTIONS.length
  const isLast = qIndex === total - 1
  const listening = mode === 'voice' && stt === 'supported' && !loading

  const submit = useCallback(() => {
    if (loading) return
    setSilence(null)
    setLoading(true)
    setTimeout(() => {
      if (isLast) {
        navigate(reportPath)
        return
      }
      setQIndex((i) => i + 1)
      setTimeLeft(TIME_LIMIT)
      setRevealed(0)
      setTextAnswer('')
      setLoading(false)
    }, 1500)
  }, [isLast, loading, navigate, reportPath])

  useEffect(() => {
    if (loading) return
    const id = setInterval(() => setTimeLeft((t) => Math.max(0, t - 1)), 1000)
    return () => clearInterval(id)
  }, [loading])

  // v0 시뮬레이션 코드: 실제 타이머·침묵 감지 자동 제출은 AIS-25에서 훅으로 다시 구현한다.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- v0 시뮬레이션 (AIS-25에서 교체)
    if (timeLeft === 0 && !loading) submit()
  }, [timeLeft, loading, submit])

  useEffect(() => {
    if (!listening || silence !== null) return
    const id = setInterval(() => {
      setRevealed((r) => Math.min(question.sampleAnswer.length, r + 2))
    }, 80)
    return () => clearInterval(id)
  }, [listening, silence, question.sampleAnswer.length])

  useEffect(() => {
    if (silence === null) return
    if (silence === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- v0 시뮬레이션 (AIS-25에서 교체)
      submit()
      return
    }
    const id = setTimeout(() => setSilence((s) => (s === null ? null : s - 1)), 1000)
    return () => clearTimeout(id)
  }, [silence, submit])

  function handleSttChange(value: SttSupport) {
    setStt(value)
    setSilence(null)
    if (value === 'unsupported') setMode('text')
  }

  function handleModeChange(value: InputMode) {
    setMode(value)
    setSilence(null)
  }

  function endInterview() {
    setEnding(true)
    navigate(reportPath)
  }

  const transcript = question.sampleAnswer.slice(0, revealed)
  const micLevels = useMockMicLevel(listening && silence === null)
  const lowTime = timeLeft <= 15

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6">
      <TestControlBar>
        <SegmentedControl
          label="음성 인식 지원 상태"
          value={stt}
          onChange={handleSttChange}
          options={[
            { value: 'supported', label: '음성 인식 정상' },
            { value: 'unsupported', label: 'Web Speech API 미지원' },
          ]}
        />
      </TestControlBar>

      {stt === 'unsupported' && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p className="leading-relaxed">
            현재 브라우저는 음성 인식(Web Speech API)을 지원하지 않습니다. 텍스트 직접 입력 모드로 자동 전환되었습니다.
            음성 답변을 원하시면 최신 Chrome 브라우저를 이용해 주세요.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="font-mono text-lg font-medium">
            Q{qIndex + 1}
            <span className="text-muted-foreground"> / {total}</span>
          </span>
          <ol className="hidden items-center gap-1 sm:flex" aria-label="진행 단계">
            {Array.from({ length: total }, (_, i) => (
              <li
                key={i}
                aria-current={i === qIndex ? 'step' : undefined}
                className={cn(
                  'h-1.5 w-8 rounded-full',
                  i < qIndex ? 'bg-primary' : i === qIndex ? 'bg-primary/50' : 'bg-muted',
                )}
              >
                <span className="sr-only">
                  {i + 1}번 문항 {i < qIndex ? '완료' : i === qIndex ? '진행 중' : '대기'}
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
          aria-label={`남은 시간 ${timeLeft}초`}
        >
          <Timer className="size-4" aria-hidden="true" />
          {formatTime(timeLeft)}
        </div>
        <Button variant="destructive" size="lg" onClick={endInterview} disabled={ending}>
          {ending && <Loader2 className="animate-spin" />}
          면접 종료
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <section aria-label="내 카메라" className="flex flex-col gap-3 lg:col-span-2">
          <CameraFeed connected />
          <div className="flex flex-col gap-2 rounded-xl border bg-card p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">마이크</span>
              <MicStatus active />
            </div>
            <MicLevelBars levels={micLevels} active={listening && silence === null} className="h-6" />
          </div>
          <p className="rounded-xl bg-muted px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
            실전 모드에서는 면접 중 점수와 피드백이 표시되지 않습니다. 모든 문항이 끝나면 AI가 답변을 분석해 리포트를
            제공합니다.
          </p>
        </section>

        <section aria-label="면접 질문과 답변" className="flex flex-col gap-4 lg:col-span-3">
          <QuestionCard question={question} index={qIndex} loading={loading} timeRatio={timeLeft / TIME_LIMIT} />
          <AnswerPanel
            mode={mode}
            onModeChange={handleModeChange}
            voiceDisabled={stt === 'unsupported'}
            listening={listening}
            transcript={transcript}
            textAnswer={textAnswer}
            onTextAnswerChange={setTextAnswer}
            silence={silence}
            silenceSeconds={SILENCE_SECONDS}
            onSimulateSilence={() => setSilence(SILENCE_SECONDS)}
            onCancelSilence={() => setSilence(null)}
            loading={loading}
            isLast={isLast}
            onSubmit={submit}
          />
        </section>
      </div>
    </div>
  )
}
