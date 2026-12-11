import { useCallback, useEffect, useRef, useState } from 'react'
import { useLatest } from '@/hooks/use-latest'

export interface UseAnswerTimerOptions {
  /** 값이 바뀌면 경과 시간을 0으로 되돌린다 (질문 전환) */
  resetKey: string | number
  /** 제한 시간(초) */
  limitSec: number
  /** true인 동안만 시간이 흐른다. false면 멈추고, 다시 true가 되면 이어서 센다 */
  running: boolean
  /** 제한 시간이 다 되면 한 번 호출한다 */
  onExpire: () => void
}

export interface UseAnswerTimerResult {
  /** 현재 질문에서 흐른 시간(초) */
  elapsedSec: number
  /** 남은 시간(초) */
  remainingSec: number
  /** 이벤트 핸들러에서 최신 경과 시간을 읽는다 (답변 제출 시 answerTimeSec) */
  getElapsedSec: () => number
}

interface Tick {
  key: string | number
  elapsed: number
}

/** 문항별 제한 시간 타이머. 1초 단위로 센다. 언마운트·정지 시 interval을 해제한다. */
export function useAnswerTimer({ resetKey, limitSec, running, onExpire }: UseAnswerTimerOptions): UseAnswerTimerResult {
  const [tick, setTick] = useState<Tick>({ key: resetKey, elapsed: 0 })
  const elapsedRef = useRef<Tick>({ key: resetKey, elapsed: 0 })
  const onExpireRef = useLatest(onExpire)

  useEffect(() => {
    if (elapsedRef.current.key !== resetKey) elapsedRef.current = { key: resetKey, elapsed: 0 }
    if (!running || elapsedRef.current.elapsed >= limitSec) return
    const id = window.setInterval(() => {
      const next = { key: resetKey, elapsed: elapsedRef.current.elapsed + 1 }
      elapsedRef.current = next
      setTick(next)
      if (next.elapsed >= limitSec) {
        window.clearInterval(id)
        onExpireRef.current()
      }
    }, 1000)
    return () => window.clearInterval(id)
  }, [resetKey, running, limitSec, onExpireRef])

  const getElapsedSec = useCallback(
    () => (elapsedRef.current.key === resetKey ? elapsedRef.current.elapsed : 0),
    [resetKey],
  )

  const elapsedSec = tick.key === resetKey ? tick.elapsed : 0
  return { elapsedSec, remainingSec: Math.max(0, limitSec - elapsedSec), getElapsedSec }
}
