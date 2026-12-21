import { useCallback, useEffect, useState } from 'react'
import { useLatest } from '@/hooks/use-latest'

export interface UseAnswerTimerOptions {
  /** 답변 마감 시각 (`performance.now()` 기준 ms). 문항마다 바뀐다 */
  deadline: number
  /** 제한 시간(초) */
  limitSec: number
  /** true인 동안만 화면 값을 갱신하고 만료를 알린다. false여도 마감 시각은 그대로라 시간은 계속 흐른다 */
  running: boolean
  /** 마감이 지나면 한 번 호출한다. 시작할 때 이미 지났으면 바로 호출한다 */
  onExpire: () => void
}

export interface UseAnswerTimerResult {
  /** 남은 시간(초) */
  remainingSec: number
  /** 이벤트 핸들러에서 지금까지 흐른 시간을 읽는다 (답변 제출 시 answerTimeSec) */
  getElapsedSec: () => number
}

function remainingAt(now: number, deadline: number, limitSec: number): number {
  return Math.min(limitSec, Math.max(0, Math.ceil((deadline - now) / 1000)))
}

/**
 * 문항별 제한 시간 타이머. 초를 세지 않고 매번 마감 시각과 단조 시계의 차이로 계산하므로,
 * 백그라운드 탭에서 타이머가 늦게 불려도 시간이 늘지 않고 기기 시계를 바꿔도 영향이 없다.
 * shortcut: 일부 OS에서는 절전 중 performance.now()가 멈춘다. 문제가 되면 화면 복귀 때 세션 상세를 다시 조회한다.
 */
export function useAnswerTimer({ deadline, limitSec, running, onExpire }: UseAnswerTimerOptions): UseAnswerTimerResult {
  const [now, setNow] = useState(() => performance.now())
  const onExpireRef = useLatest(onExpire)

  useEffect(() => {
    if (!running) return
    let id: number | undefined
    let expired = false
    const tick = () => {
      window.clearTimeout(id)
      if (expired) return
      const current = performance.now()
      setNow(current)
      const left = deadline - current
      if (left <= 0) {
        expired = true
        onExpireRef.current()
        return
      }
      // 표시 초가 바뀌는 시점에 맞춰 다시 계산한다
      id = window.setTimeout(tick, Math.ceil(left % 1000) || 1000)
    }
    id = window.setTimeout(tick, 0)
    // 백그라운드에서 돌아오면 늦춰진 타이머를 기다리지 않고 바로 다시 계산한다
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [deadline, running, onExpireRef])

  const getElapsedSec = useCallback(
    () => limitSec - remainingAt(performance.now(), deadline, limitSec),
    [deadline, limitSec],
  )

  return { remainingSec: remainingAt(now, deadline, limitSec), getElapsedSec }
}
