import { useLayoutEffect, useRef } from 'react'

/** 타이머 콜백 안에서 최신 값을 읽기 위한 ref. 렌더링이 끝난 뒤에 갱신한다. */
export function useLatest<T>(value: T) {
  const ref = useRef(value)
  useLayoutEffect(() => {
    ref.current = value
  })
  return ref
}
