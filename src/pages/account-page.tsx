import { ProfileSection } from '@/components/account/profile-section'

export function AccountPage() {
  return (
    <>
      <title>계정 설정 | ai-interview</title>
      <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">계정 설정</h1>
          <p className="text-muted-foreground">내 프로필과 비밀번호를 관리합니다.</p>
        </div>
        <ProfileSection />
      </div>
    </>
  )
}
