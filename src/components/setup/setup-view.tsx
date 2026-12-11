import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ArrowRight, Check, Loader2, ShieldAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CameraFeed, MicLevelBars, MicStatus } from '@/components/media-preview'
import { SegmentedControl, TestControlBar } from '@/components/test-controls'
import { CAREER_LABEL, JOB_ROLES, type Career } from '@/lib/mock-data'
import { cn } from '@/lib/utils'

type DeviceState = 'granted' | 'denied'

export function SetupView() {
  const navigate = useNavigate()
  const [role, setRole] = useState<string>('BACKEND')
  const [career, setCareer] = useState<Career>('NEW')
  const [device, setDevice] = useState<DeviceState>('granted')
  const [starting, setStarting] = useState(false)

  const ready = device === 'granted'

  function start() {
    setStarting(true)
    setTimeout(() => navigate('/interview'), 800)
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 md:py-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">면접 설정 및 장비 점검</h1>
        <p className="leading-relaxed text-muted-foreground">
          희망 직무와 경력을 선택하고, 카메라와 마이크가 정상적으로 동작하는지 확인해 주세요.
        </p>
      </div>

      <TestControlBar>
        <SegmentedControl
          label="장비 권한 상태"
          value={device}
          onChange={setDevice}
          options={[
            { value: 'granted', label: '정상 연결' },
            { value: 'denied', label: '권한 거부됨' },
          ]}
        />
      </TestControlBar>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>희망 직무</CardTitle>
            <CardDescription>직무에 맞는 질문 세트와 평가 기준이 적용됩니다.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <div role="radiogroup" aria-label="희망 직무" className="grid gap-2 sm:grid-cols-2">
              {JOB_ROLES.map((job) => {
                const active = role === job.value
                return (
                  <button
                    key={job.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setRole(job.value)}
                    className={cn(
                      'flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                      active ? 'border-primary bg-secondary' : 'hover:bg-muted',
                    )}
                  >
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm font-medium">{job.label}</span>
                      <span className="text-xs text-muted-foreground">{job.description}</span>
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
              <span id="career-label" className="text-sm font-medium">
                경력 구분
              </span>
              <div
                role="radiogroup"
                aria-labelledby="career-label"
                className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1"
              >
                {(['NEW', 'EXPERIENCED'] as Career[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={career === c}
                    onClick={() => setCareer(c)}
                    className={cn(
                      'flex flex-col items-center rounded-lg py-2.5 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                      career === c
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {CAREER_LABEL[c]}
                    <span className="font-mono text-[10px] tracking-wider text-muted-foreground">{c}</span>
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>장비 점검</CardTitle>
            <CardDescription>getUserMedia로 카메라·마이크 접근 권한을 확인합니다.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <CameraFeed connected={ready} />
            <div className="flex flex-col gap-2 rounded-xl border p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">마이크 입력 레벨</span>
                <MicStatus active={ready} />
              </div>
              <MicLevelBars active={ready} />
              <p className="text-xs text-muted-foreground">
                {ready ? '말을 해보세요. 막대가 움직이면 정상입니다.' : '입력이 감지되지 않습니다.'}
              </p>
            </div>

            {!ready && (
              <Alert variant="destructive">
                <ShieldAlert aria-hidden="true" />
                <AlertTitle>카메라·마이크 권한이 거부되었습니다</AlertTitle>
                <AlertDescription>
                  <ol className="mt-1 list-decimal pl-4 leading-relaxed">
                    <li>주소창 왼쪽의 자물쇠(사이트 정보) 아이콘을 클릭하세요.</li>
                    <li>카메라와 마이크 권한을 &apos;허용&apos;으로 변경하세요.</li>
                    <li>페이지를 새로고침한 뒤 다시 점검해 주세요.</li>
                  </ol>
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center">
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{JOB_ROLES.find((j) => j.value === role)?.label}</span> ·{' '}
          {CAREER_LABEL[career]} · 총 5문항 (꼬리 질문 포함) · 문항당 90초
        </p>
        <Button size="lg" className="h-11 px-5 text-base" disabled={!ready || starting} onClick={start}>
          {starting ? <Loader2 className="animate-spin" /> : null}
          모의 면접 시작하기
          {!starting && <ArrowRight data-icon="inline-end" />}
        </Button>
      </div>
    </div>
  )
}
