import { Navigate, Outlet, useLocation } from 'react-router'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/auth/auth-context'

/** 화면 전체 로딩 표시 (인증 확인, OAuth 코드 교환 등) */
export function FullPageLoading({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[calc(100dvh-4rem)] flex-col items-center justify-center gap-3"
    >
      <Loader2 className="size-8 animate-spin text-primary" aria-hidden="true" />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  )
}

/**
 * 로그인이 필요한 라우트를 감싸는 레이아웃 요소.
 * 미인증이면 가려던 위치를 state.from에 담아 /login으로 보낸다.
 * (사용 중 토큰 갱신이 실패해 status가 unauthenticated로 바뀌어도 여기서 로그인 화면으로 이동한다)
 */
export function RequireAuth() {
  const { status, user } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <FullPageLoading label="로그인 상태를 확인하는 중..." />
  }
  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  // 다른 탭에서 다른 계정으로 로그인하면 화면을 다시 마운트해 이전 사용자의 화면 상태(폼·목록)를 남기지 않는다 (5-1 3-1)
  return <Outlet key={user?.userId} />
}
