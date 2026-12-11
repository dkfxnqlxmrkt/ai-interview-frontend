import { useEffect, useState } from 'react'
import { Mic, MicOff, VideoOff } from 'lucide-react'
import { cn } from '@/lib/utils'

const BAR_COUNT = 24

const IDLE_LEVELS: number[] = Array(BAR_COUNT).fill(0.08)

function useMockMicLevel(active: boolean) {
  const [levels, setLevels] = useState<number[]>(IDLE_LEVELS)

  useEffect(() => {
    if (!active) return
    const id = setInterval(() => {
      const base = 0.25 + Math.random() * 0.5
      setLevels(
        Array.from({ length: BAR_COUNT }, (_, i) =>
          Math.min(1, base * (0.4 + Math.random()) * (1 - Math.abs(i - BAR_COUNT / 2) / BAR_COUNT)),
        ),
      )
    }, 120)
    return () => clearInterval(id)
  }, [active])

  return active ? levels : IDLE_LEVELS
}

export function MicLevelBars({ active, className }: { active: boolean; className?: string }) {
  const levels = useMockMicLevel(active)
  return (
    <div className={cn('flex h-8 items-end gap-0.5', className)} aria-hidden="true">
      {levels.map((level, i) => (
        <span
          key={i}
          className={cn(
            'w-1.5 flex-1 rounded-full transition-[height] duration-100',
            active ? 'bg-primary' : 'bg-muted-foreground/30',
          )}
          style={{ height: `${Math.max(8, level * 100)}%` }}
        />
      ))}
    </div>
  )
}

export function CameraFeed({
  connected,
  label = '내 카메라',
  className,
}: {
  connected: boolean
  label?: string
  className?: string
}) {
  return (
    <div className={cn('relative aspect-video overflow-hidden rounded-xl bg-foreground', className)}>
      {connected ? (
        <>
          <img
            src="/images/webcam-preview.png"
            alt="웹캠 미리보기 화면"
            className="absolute inset-0 size-full -scale-x-100 object-cover"
          />
          <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-foreground/70 px-2.5 py-1 text-xs font-medium text-primary-foreground backdrop-blur">
            <span className="size-1.5 animate-pulse rounded-full bg-destructive" aria-hidden="true" />
            LIVE · {label}
          </span>
        </>
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-primary-foreground/70">
          <VideoOff className="size-8" aria-hidden="true" />
          <span className="text-sm">카메라에 접근할 수 없습니다</span>
        </div>
      )}
    </div>
  )
}

export function MicStatus({ active }: { active: boolean }) {
  return (
    <span className={cn('flex items-center gap-1.5 text-xs font-medium', active ? 'text-success' : 'text-destructive')}>
      {active ? <Mic className="size-3.5" aria-hidden="true" /> : <MicOff className="size-3.5" aria-hidden="true" />}
      {active ? '마이크 연결됨' : '마이크 권한 없음'}
    </span>
  )
}
