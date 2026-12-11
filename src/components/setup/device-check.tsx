import type { ReactNode } from 'react'
import { AlertTriangle, Loader2, MousePointerClick, RotateCcw, ShieldAlert, Unplug } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { CameraFeed, MicLevelBars, MicStatus } from '@/components/media-preview'
import type { MediaDevicesStatus } from '@/hooks/use-media-devices'
import type { MediaKind } from '@/hooks/browser-media'

export type DeviceCheckProps = {
  status: MediaDevicesStatus
  stream: MediaStream | null
  hasVideo: boolean
  hasAudio: boolean
  missingKinds: readonly MediaKind[]
  /** 막대별 마이크 입력 레벨 (useAudioLevel) */
  levels: readonly number[]
  /** AudioContext가 자동재생 정책으로 멈춰 있음 */
  audioSuspended: boolean
  onRetry: () => void
  onResumeAudio: () => void
}

const KIND_LABEL: Record<MediaKind, string> = { video: '카메라', audio: '마이크' }

function kindsText(kinds: readonly MediaKind[]): string {
  if (kinds.length === 0) return '카메라 또는 마이크'
  return kinds.map((k) => KIND_LABEL[k]).join('와 ')
}

/** 끊어진(또는 없는) 장치 종류 */
function lostKinds(hasVideo: boolean, hasAudio: boolean): MediaKind[] {
  const kinds: MediaKind[] = []
  if (!hasVideo) kinds.push('video')
  if (!hasAudio) kinds.push('audio')
  return kinds
}

type Notice = {
  tone: 'info' | 'destructive'
  icon: ReactNode
  title: string
  description: string
  retryLabel?: string
}

/** 장치 상태별 안내. ready(카메라·마이크 모두 있음)면 null */
function noticeOf(props: DeviceCheckProps): Notice | null {
  const { status, hasVideo, hasAudio, missingKinds } = props
  switch (status) {
    case 'ready': {
      if (hasVideo && hasAudio) return null
      const kinds = lostKinds(hasVideo, hasAudio)
      return {
        tone: 'destructive',
        icon: <Unplug aria-hidden="true" />,
        title: `${kindsText(kinds)}를 사용할 수 없습니다`,
        description: `${kindsText(kinds)}가 연결되어 있는지 확인한 뒤 [다시 시도]를 눌러 주세요.`,
      }
    }
    case 'requesting':
      return {
        tone: 'info',
        icon: <Loader2 className="animate-spin" aria-hidden="true" />,
        title: '권한 요청 중',
        description: '카메라와 마이크 권한을 요청하고 있습니다. 브라우저 팝업에서 허용을 눌러 주세요.',
      }
    case 'denied':
      return {
        tone: 'destructive',
        icon: <ShieldAlert aria-hidden="true" />,
        title: '카메라·마이크 권한이 차단되었습니다',
        description:
          "카메라·마이크 권한이 차단되었습니다. 주소창 왼쪽의 사이트 설정에서 카메라와 마이크를 '허용'으로 바꾼 뒤 [다시 시도]를 눌러 주세요.",
      }
    case 'not-found':
      return {
        tone: 'destructive',
        icon: <Unplug aria-hidden="true" />,
        title: '장치를 찾을 수 없습니다',
        description: `연결된 ${kindsText(missingKinds)}를 찾을 수 없습니다. 장치를 연결한 뒤 [다시 시도]를 눌러 주세요.`,
      }
    case 'in-use':
      return {
        tone: 'destructive',
        icon: <AlertTriangle aria-hidden="true" />,
        title: '장치를 사용 중입니다',
        description:
          '다른 프로그램이 카메라나 마이크를 사용 중입니다. 화상회의 앱이나 다른 브라우저 탭을 닫은 뒤 [다시 시도]를 눌러 주세요.',
      }
    case 'unsupported':
      return {
        tone: 'destructive',
        icon: <AlertTriangle aria-hidden="true" />,
        title: '지원하지 않는 브라우저입니다',
        description:
          '이 브라우저에서는 카메라·마이크를 사용할 수 없습니다. 최신 Chrome 또는 Edge에서 HTTPS 주소로 접속해 주세요.',
      }
    case 'disconnected': {
      const kinds = lostKinds(hasVideo, hasAudio)
      return {
        tone: 'destructive',
        icon: <Unplug aria-hidden="true" />,
        title: '장치 연결이 끊어졌습니다',
        description: `${kindsText(kinds)} 연결이 끊어졌습니다. 장치를 다시 연결한 뒤 [다시 시도]를 눌러 주세요.`,
      }
    }
    case 'error':
      return {
        tone: 'destructive',
        icon: <AlertTriangle aria-hidden="true" />,
        title: '장비를 시작하지 못했습니다',
        description:
          '카메라·마이크를 시작하지 못했습니다. [다시 시도]를 눌러 주세요. 계속 실패하면 브라우저를 다시 시작해 주세요.',
      }
    case 'idle':
      return {
        tone: 'info',
        icon: <RotateCcw aria-hidden="true" />,
        title: '장비 점검 대기 중',
        description: '[장비 점검 시작]을 눌러 카메라와 마이크를 확인해 주세요.',
        retryLabel: '장비 점검 시작',
      }
  }
}

/** 대기실 장비 점검 카드 본문. 스트림은 상위에서 useMediaDevices로 한 번만 얻어 내려준다. */
export function DeviceCheck(props: DeviceCheckProps) {
  const { status, stream, hasVideo, hasAudio, levels, audioSuspended, onRetry, onResumeAudio } = props
  const notice = noticeOf(props)
  const micActive = status === 'ready' && hasAudio
  const micInactiveLabel = status === 'denied' ? '마이크 권한 없음' : '마이크 연결 안 됨'

  return (
    <div className="flex flex-col gap-4">
      <CameraFeed stream={hasVideo ? stream : null} />

      <div className="flex flex-col gap-2 rounded-xl border p-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">마이크 입력 레벨</span>
          <MicStatus active={micActive} inactiveLabel={micInactiveLabel} />
        </div>
        <MicLevelBars levels={levels} active={micActive && !audioSuspended} />
        {micActive && audioSuspended ? (
          <button
            type="button"
            onClick={onResumeAudio}
            className="flex items-center gap-1.5 self-start rounded-md text-xs font-medium text-primary underline-offset-3 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <MousePointerClick className="size-3.5" aria-hidden="true" />
            마이크 레벨을 보려면 화면을 한 번 클릭해 주세요.
          </button>
        ) : (
          <p className="text-xs text-muted-foreground">
            {micActive ? '말을 해보세요. 막대가 움직이면 정상입니다.' : '입력이 감지되지 않습니다.'}
          </p>
        )}
      </div>

      {notice && (
        <Alert
          variant={notice.tone === 'destructive' ? 'destructive' : 'default'}
          // 권한 요청 중 안내는 경고가 아니므로 status로 알린다
          role={notice.tone === 'destructive' ? 'alert' : 'status'}
        >
          {notice.icon}
          <AlertTitle>{notice.title}</AlertTitle>
          <AlertDescription>
            <p className="leading-relaxed">{notice.description}</p>
            {status !== 'requesting' && (
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                <RotateCcw data-icon="inline-start" aria-hidden="true" />
                {notice.retryLabel ?? '다시 시도'}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}
    </div>
  )
}
