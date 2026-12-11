import { useEffect, useRef } from 'react'
import { Mic, MicOff, VideoOff } from 'lucide-react'
import { cn } from '@/lib/utils'

/** 레벨 미터 막대 수. useAudioLevel의 기본 bars와 같다 */
const MIC_BAR_COUNT = 24

const IDLE_LEVEL = 0.08

/** 막대별 입력 레벨(0~1)을 그린다. 측정은 useAudioLevel 등 호출하는 쪽이 한다. */
export function MicLevelBars({
  levels,
  active,
  className,
}: {
  levels: readonly number[]
  active: boolean
  className?: string
}) {
  const bars = levels.length > 0 ? levels : Array<number>(MIC_BAR_COUNT).fill(0)
  return (
    <div className={cn('flex h-8 items-end gap-0.5', className)} aria-hidden="true">
      {bars.map((level, i) => (
        <span
          key={i}
          className={cn(
            'w-1.5 flex-1 rounded-full transition-[height] duration-100',
            active ? 'bg-primary' : 'bg-muted-foreground/30',
          )}
          style={{ height: `${Math.max(IDLE_LEVEL, active ? level : 0) * 100}%` }}
        />
      ))}
    </div>
  )
}

/**
 * 웹캠 미리보기.
 * - `stream`이 있으면 실제 영상을 좌우 반전해 보여준다. (소리는 내보내지 않음)
 * - `stream` 없이 `connected`만 true면 v0 데모 이미지를 보여준다. (면접 화면 미디어 연동 AIS-25에서 제거)
 * - 둘 다 없으면 '카메라에 접근할 수 없습니다' 안내.
 */
export function CameraFeed({
  stream,
  connected = false,
  label = '내 카메라',
  className,
}: {
  stream?: MediaStream | null
  connected?: boolean
  label?: string
  className?: string
}) {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video || !stream) return
    video.srcObject = stream
    // autoPlay가 막히는 브라우저 대비. 실패해도 다음 사용자 동작에서 재생된다.
    void video.play().catch(() => {})
    return () => {
      // 트랙 정지는 스트림 소유자(useMediaDevices)가 한다. 여기서는 연결만 끊는다.
      video.srcObject = null
    }
  }, [stream])

  const live = Boolean(stream) || connected

  return (
    <div className={cn('relative aspect-video overflow-hidden rounded-xl bg-foreground', className)}>
      {stream ? (
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          aria-label={`${label} 미리보기`}
          className="absolute inset-0 size-full -scale-x-100 object-cover"
        />
      ) : connected ? (
        <img
          src="/images/webcam-preview.png"
          alt="웹캠 미리보기 화면"
          className="absolute inset-0 size-full -scale-x-100 object-cover"
        />
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-primary-foreground/70">
          <VideoOff className="size-8" aria-hidden="true" />
          <span className="text-sm">카메라에 접근할 수 없습니다</span>
        </div>
      )}
      {live && (
        <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-foreground/70 px-2.5 py-1 text-xs font-medium text-primary-foreground backdrop-blur">
          <span className="size-1.5 animate-pulse rounded-full bg-destructive" aria-hidden="true" />
          LIVE · {label}
        </span>
      )}
    </div>
  )
}

export function MicStatus({
  active,
  activeLabel = '마이크 연결됨',
  inactiveLabel = '마이크 권한 없음',
}: {
  active: boolean
  activeLabel?: string
  inactiveLabel?: string
}) {
  return (
    <span className={cn('flex items-center gap-1.5 text-xs font-medium', active ? 'text-success' : 'text-destructive')}>
      {active ? <Mic className="size-3.5" aria-hidden="true" /> : <MicOff className="size-3.5" aria-hidden="true" />}
      {active ? activeLabel : inactiveLabel}
    </span>
  )
}
