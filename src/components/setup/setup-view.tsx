import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { AlertTriangle, ArrowRight, Check, Loader2 } from 'lucide-react'
import { hasErrorCode, isApiError, errorMessage } from '@/api/errors'
import { createSession } from '@/api/interviews'
import { saveSessionHandoff } from '@/api/session-handoff'
import type { Experience, Occupation } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { DeviceCheck } from '@/components/setup/device-check'
import { isSpeechRecognitionSupported } from '@/hooks/speech-recognition'
import { useAudioLevel } from '@/hooks/use-audio-level'
import { useMediaDevices } from '@/hooks/use-media-devices'
import { EXPERIENCE_LABEL, EXPERIENCE_OPTIONS, OCCUPATION_LABEL, OCCUPATION_OPTIONS } from '@/lib/interview-labels'
import { ANSWER_TIME_LIMIT_SEC } from '@/lib/interview-config'
import { cn } from '@/lib/utils'

/** 세션 생성 실패 안내 문구 */
function createErrorMessage(error: unknown): string {
  if (hasErrorCode(error, 'AI_WORKER_UNAVAILABLE', 'AI_WORKER_TIMEOUT')) {
    return 'AI 면접관을 준비하지 못했습니다. 잠시 후 다시 시도해 주세요.'
  }
  if (hasErrorCode(error, 'INVALID_INPUT')) {
    return '선택한 직무나 경력 값이 올바르지 않습니다. 선택을 확인한 뒤 다시 시도해 주세요.'
  }
  return errorMessage(error)
}

export function SetupView() {
  const navigate = useNavigate()
  const [occupation, setOccupation] = useState<Occupation | null>(null)
  const [experience, setExperience] = useState<Experience>('NEW')
  const [starting, setStarting] = useState(false)
  const [createError, setCreateError] = useState<unknown>(null)

  // 카메라·마이크 스트림은 여기서 한 번만 얻는다. 화면을 떠나면(언마운트) 훅이 트랙을 정지한다.
  const media = useMediaDevices()
  const audio = useAudioLevel(media.stream)

  // 중복 클릭 방지 (상태 반영 전에 다시 눌려도 요청은 한 번만)
  const inFlightRef = useRef(false)
  // 요청 중에 화면을 떠났으면 성공해도 이동하지 않는다
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const devicesReady = media.status === 'ready' && media.hasVideo && media.hasAudio
  // 일반 사용자는 음성으로만 답변하므로 미지원 브라우저면 시작을 막는다. 관리자는 텍스트로 답변할 수 있다
  const speechBlocked = useAuth().user?.role !== 'ROLE_ADMIN' && !isSpeechRecognitionSupported()
  const canStart = devicesReady && !speechBlocked && occupation !== null && !starting

  async function start() {
    if (!canStart || occupation === null || inFlightRef.current) return
    inFlightRef.current = true
    setStarting(true)
    setCreateError(null)
    try {
      const session = await createSession({ occupation, experience })
      saveSessionHandoff(session)
      if (mountedRef.current) navigate(`/interview/${session.sessionId}`)
    } catch (error) {
      // 자동 재시도하지 않는다. 사용자가 버튼으로 다시 시도한다.
      if (mountedRef.current) setCreateError(error)
    } finally {
      inFlightRef.current = false
      if (mountedRef.current) setStarting(false)
    }
  }

  const traceId = isApiError(createError) ? createError.traceId : null

  function startHint(): string | null {
    if (speechBlocked) return '음성 인식을 지원하는 최신 Chrome 브라우저에서 시작할 수 있습니다.'
    if (occupation === null) return '희망 직무를 선택해 주세요.'
    if (!devicesReady) return '카메라와 마이크가 연결되어야 면접을 시작할 수 있습니다.'
    return null
  }
  const hint = startHint()

  return (
    // 자동재생 정책으로 멈춘 오디오 분석은 화면 아무 곳이나 클릭하면 다시 시작한다
    <div
      className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 md:py-10"
      onClick={audio.suspended ? audio.resume : undefined}
    >
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">면접 설정 및 장비 점검</h1>
        <p className="leading-relaxed text-muted-foreground">
          희망 직무와 경력을 선택하고, 카메라와 마이크가 정상적으로 동작하는지 확인해 주세요.
        </p>
      </div>

      {speechBlocked && (
        <Alert variant="destructive">
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>음성 인식을 지원하지 않는 브라우저입니다</AlertTitle>
          <AlertDescription>
            면접 답변은 음성으로만 할 수 있습니다. 최신 Chrome 브라우저로 다시 접속해 주세요.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>희망 직무</CardTitle>
            <CardDescription>직무에 맞는 질문 세트와 평가 기준이 적용됩니다.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <div role="radiogroup" aria-label="희망 직무" className="grid gap-2 sm:grid-cols-2">
              {OCCUPATION_OPTIONS.map((option) => {
                const active = occupation === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={starting}
                    onClick={() => setOccupation(option.value)}
                    className={cn(
                      'flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60',
                      active ? 'border-primary bg-secondary' : 'hover:bg-muted',
                    )}
                  >
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm font-medium">{option.label}</span>
                      <span className="text-xs text-muted-foreground">{option.description}</span>
                    </span>
                    <span
                      className={cn(
                        'flex size-5 shrink-0 items-center justify-center rounded-full border',
                        active ? 'border-primary bg-primary text-primary-foreground' : 'bg-card',
                      )}
                      aria-hidden="true"
                    >
                      {active && <Check className="size-3" />}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="flex flex-col gap-2.5">
              <span id="experience-label" className="text-sm font-medium">
                경력 구분
              </span>
              <div
                role="radiogroup"
                aria-labelledby="experience-label"
                className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1"
              >
                {EXPERIENCE_OPTIONS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={experience === value}
                    disabled={starting}
                    onClick={() => setExperience(value)}
                    className={cn(
                      'flex flex-col items-center rounded-lg py-2.5 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60',
                      experience === value
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {EXPERIENCE_LABEL[value]}
                    <span className="font-mono text-[10px] tracking-wider text-muted-foreground">{value}</span>
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>장비 점검</CardTitle>
            <CardDescription>카메라와 마이크가 정상적으로 동작하는지 확인합니다.</CardDescription>
          </CardHeader>
          <CardContent>
            <DeviceCheck
              status={media.status}
              stream={media.stream}
              hasVideo={media.hasVideo}
              hasAudio={media.hasAudio}
              missingKinds={media.missingKinds}
              levels={audio.levels}
              audioSuspended={audio.suspended}
              onRetry={media.retry}
              onResumeAudio={audio.resume}
            />
          </CardContent>
        </Card>
      </div>

      {createError !== null && (
        <Alert variant="destructive">
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>면접을 시작하지 못했습니다</AlertTitle>
          <AlertDescription>
            <p className="leading-relaxed">{createErrorMessage(createError)}</p>
            {traceId && <p className="font-mono text-xs text-muted-foreground">문의 코드: {traceId}</p>}
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-0.5 text-sm">
          <p className="text-muted-foreground">
            <span className="font-medium text-foreground">
              {occupation === null ? '직무 미선택' : OCCUPATION_LABEL[occupation]}
            </span>{' '}
            · {EXPERIENCE_LABEL[experience]} · 문항당 답변 시간 {ANSWER_TIME_LIMIT_SEC}초 (꼬리 질문 포함)
          </p>
          <p id="start-hint" className="text-xs text-muted-foreground" aria-live="polite">
            {starting ? 'AI 면접관이 첫 질문을 준비하고 있습니다...' : hint}
          </p>
        </div>
        <Button
          size="lg"
          className="h-11 px-5 text-base"
          disabled={!canStart}
          aria-describedby="start-hint"
          onClick={() => void start()}
        >
          {starting ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {createError !== null && !starting ? '다시 시도' : '모의 면접 시작하기'}
          {!starting && <ArrowRight data-icon="inline-end" aria-hidden="true" />}
        </Button>
      </div>
    </div>
  )
}
