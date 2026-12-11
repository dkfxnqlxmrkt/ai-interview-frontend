import { useNavigation } from 'react-router'

/**
 * 화면 전환 중(lazy 라우트 모듈을 받는 동안) 화면 위쪽에 진행 막대를 보여준다.
 * 전환이 끝날 때까지 이전 화면은 그대로 남는다.
 */
export function RouteTransitionIndicator() {
  const navigation = useNavigation()
  if (navigation.state !== 'loading') return null

  return (
    <div role="status" aria-live="polite" className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-primary/20">
      <div className="h-full w-1/3 animate-pulse bg-primary" />
      <span className="sr-only">화면을 불러오는 중...</span>
    </div>
  )
}
