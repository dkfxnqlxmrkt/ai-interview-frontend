import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAnswerTimer } from '@/hooks/use-answer-timer'

/** 화면 타이머가 늦게 불리는 상황: setTimeout은 그대로 두고 단조 시계만 앞으로 옮긴다 */
let skew = 0

function renderTimer(remainingSec: number, running = true) {
  const onExpire = vi.fn()
  const deadline = performance.now() + remainingSec * 1000
  const view = renderHook(
    (props: { running: boolean }) => useAnswerTimer({ deadline, limitSec: 90, onExpire, ...props }),
    {
      initialProps: { running },
    },
  )
  return { ...view, onExpire }
}

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))

describe('useAnswerTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    skew = 0
    const realNow = performance.now.bind(performance)
    vi.spyOn(performance, 'now').mockImplementation(() => realNow() + skew)
    return () => vi.restoreAllMocks()
  })

  it('남은 시간에서 시작해 마감에 한 번 만료된다', () => {
    const { result, onExpire } = renderTimer(47)
    expect(result.current.remainingSec).toBe(47)
    expect(result.current.getElapsedSec()).toBe(43)
    advance(46_999)
    expect(onExpire).not.toHaveBeenCalled()
    advance(5_000)
    expect(onExpire).toHaveBeenCalledTimes(1)
    expect(result.current.remainingSec).toBe(0)
    expect(result.current.getElapsedSec()).toBe(90)
  })

  it('타이머가 느려져도 늦춰진 만큼 한 번에 줄고 마감을 넘기면 바로 만료된다', () => {
    const { result, onExpire } = renderTimer(90)
    advance(1_000)
    skew = 60_000
    advance(1_000)
    expect(result.current.remainingSec).toBeLessThanOrEqual(29)
    skew = 120_000
    advance(1_000)
    expect(onExpire).toHaveBeenCalledTimes(1)
  })

  it('탭이 다시 보이면 타이머를 기다리지 않고 바로 다시 계산한다', () => {
    const { onExpire } = renderTimer(90)
    advance(0)
    skew = 100_000
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(onExpire).toHaveBeenCalledTimes(1)
  })

  it('멈춰 있는 동안에도 시간은 흐르고, 다시 시작하면 반영한다', () => {
    const { result, rerender, onExpire } = renderTimer(90)
    advance(1_000)
    rerender({ running: false })
    advance(30_000)
    rerender({ running: true })
    advance(0)
    expect(result.current.remainingSec).toBe(59)
    rerender({ running: false })
    advance(90_000)
    expect(onExpire).not.toHaveBeenCalled()
    rerender({ running: true })
    advance(0)
    expect(onExpire).toHaveBeenCalledTimes(1)
  })
})
