import { useCallback, useEffect, useState } from 'react'
import { useLatest } from '@/hooks/use-latest'

export interface UseSilenceDetectorOptions {
  /**
   * 말소리 활동 표시. 값이 바뀔 때마다(새 인식 결과) 침묵 시간을 0부터 다시 센다.
   * 보통 STT transcript(확정 + 중간 결과)를 넘긴다.
   */
  activity: string
  /** true인 동안만 감지한다 (음성 모드·답변 중·인식된 말이 있을 때) */
  enabled: boolean
  /** 침묵이 이 시간(초) 이어지면 onSilence를 호출한다 */
  timeoutSec: number
  onSilence: () => void
}

export interface UseSilenceDetectorResult {
  /** 자동 제출까지 남은 초. 감지 중이 아니거나 아직 1초도 안 지났으면 null */
  remainingSec: number | null
  /** 지금 활동 기준 자동 제출을 취소한다. 다시 말하면(activity 변경) 감지를 재개한다 */
  cancel: () => void
}

interface Count {
  activity: string
  elapsed: number
}

/**
 * 마지막 음성 인식 결과 뒤 침묵 시간을 센다. 침묵이 timeoutSec 이어지면 onSilence를 한 번 호출한다.
 * enabled가 false가 되거나 언마운트되면 타이머를 해제한다.
 */
export function useSilenceDetector({
  activity,
  enabled,
  timeoutSec,
  onSilence,
}: UseSilenceDetectorOptions): UseSilenceDetectorResult {
  const [count, setCount] = useState<Count | null>(null)
  const [cancelledFor, setCancelledFor] = useState<string | null>(null)
  const onSilenceRef = useLatest(onSilence)
  const counting = enabled && cancelledFor !== activity

  useEffect(() => {
    if (!counting) return
    let elapsed = 0
    const id = window.setInterval(() => {
      elapsed += 1
      setCount({ activity, elapsed })
      if (elapsed >= timeoutSec) {
        window.clearInterval(id)
        onSilenceRef.current()
      }
    }, 1000)
    return () => {
      window.clearInterval(id)
      // 멈췄다가 같은 활동으로 다시 셀 때 이전 카운트다운이 잠깐 보이지 않게 비운다
      setCount(null)
    }
  }, [counting, activity, timeoutSec, onSilenceRef])

  const cancel = useCallback(() => setCancelledFor(activity), [activity])

  const remainingSec =
    counting && count !== null && count.activity === activity ? Math.max(0, timeoutSec - count.elapsed) : null
  return { remainingSec, cancel }
}
