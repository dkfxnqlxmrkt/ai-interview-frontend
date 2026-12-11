import { Navigate, useLocation } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import { AuthCard } from '@/components/login/auth-card'
import { LoginIntro } from '@/components/login/login-intro'
import { redirectTargetFrom } from '@/components/login/login-redirect'
import { FullPageLoading } from '@/components/require-auth'

export function LoginPage() {
  const { status } = useAuth()
  const location = useLocation()

  // 이미 로그인했으면 가려던 화면(없으면 /setup)으로 보낸다
  if (status === 'authenticated') {
    return <Navigate to={redirectTargetFrom(location.state)} replace />
  }

  return (
    <>
      <title>로그인 | ai-interview</title>
      {status === 'loading' ? (
        <FullPageLoading label="로그인 상태를 확인하는 중..." />
      ) : (
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-10 md:py-16 lg:grid-cols-2 lg:gap-16">
          <LoginIntro />
          <AuthCard />
        </div>
      )}
    </>
  )
}
