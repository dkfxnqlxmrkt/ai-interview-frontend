import { AuthCard } from '@/components/login/auth-card'
import { LoginIntro } from '@/components/login/login-intro'

export function LoginPage() {
  return (
    <>
      <title>로그인 | ai-interview</title>
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-10 md:py-16 lg:grid-cols-2 lg:gap-16">
        <LoginIntro />
        <AuthCard />
      </div>
    </>
  )
}
