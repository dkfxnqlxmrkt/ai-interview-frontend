import { useEffect, useState } from 'react'

// v0 데모: 면접 화면 마이크 레벨 시뮬레이션. 실제 미디어 연결(AIS-25)에서 useAudioLevel로 바꾸고 지운다.

const BAR_COUNT = 24
const IDLE_LEVELS: number[] = Array<number>(BAR_COUNT).fill(0.08)

export function useMockMicLevel(active: boolean): number[] {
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
