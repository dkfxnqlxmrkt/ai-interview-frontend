import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Loader2 } from 'lucide-react'
import { useApp } from '@/components/app-context'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { GoogleIcon } from '@/components/login/google-icon'

export function AuthCard() {
  const navigate = useNavigate()
  const { login } = useApp()
  const [tab, setTab] = useState<'login' | 'signup'>('login')
  const [pending, setPending] = useState<'google' | 'local' | null>(null)

  function finish(provider: 'GOOGLE' | 'LOCAL') {
    setPending(provider === 'GOOGLE' ? 'google' : 'local')
    setTimeout(() => {
      login(provider)
      navigate('/setup')
    }, 700)
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    finish('LOCAL')
  }

  return (
    <Card className="w-full max-w-md justify-self-center shadow-xl shadow-primary/5 lg:justify-self-end">
      <CardHeader>
        <CardTitle className="text-xl">{tab === 'login' ? '다시 오신 걸 환영해요' : '계정 만들기'}</CardTitle>
        <CardDescription>
          {tab === 'login' ? '로그인하고 면접 연습을 이어가세요.' : '1분이면 첫 모의 면접을 시작할 수 있어요.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <Button
          size="lg"
          variant="outline"
          className="h-11 w-full gap-2.5 border-primary/30 text-base font-medium shadow-sm"
          onClick={() => finish('GOOGLE')}
          disabled={pending !== null}
        >
          {pending === 'google' ? <Loader2 className="size-5 animate-spin" /> : <GoogleIcon className="size-5" />}
          Google로 계속하기
        </Button>

        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          또는 아이디로 {tab === 'login' ? '로그인' : '가입'}
          <span className="h-px flex-1 bg-border" />
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as 'login' | 'signup')}>
          <TabsList className="w-full">
            <TabsTrigger value="login">로그인</TabsTrigger>
            <TabsTrigger value="signup">회원가입</TabsTrigger>
          </TabsList>

          <TabsContent value="login" className="pt-4">
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="login-id">아이디</Label>
                <Input id="login-id" name="id" autoComplete="username" placeholder="아이디를 입력하세요" required />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="login-pw">비밀번호</Label>
                <Input
                  id="login-pw"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="비밀번호를 입력하세요"
                  required
                />
              </div>
              <Button type="submit" size="lg" className="h-10 w-full" disabled={pending !== null}>
                {pending === 'local' && <Loader2 className="animate-spin" />}
                로그인
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="signup" className="pt-4">
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="signup-name">이름</Label>
                <Input id="signup-name" name="name" autoComplete="name" placeholder="홍길동" required />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="signup-id">아이디</Label>
                <Input id="signup-id" name="id" autoComplete="username" placeholder="영문, 숫자 4~20자" required />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="signup-email">이메일</Label>
                <Input
                  id="signup-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  required
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="signup-pw">비밀번호</Label>
                <Input
                  id="signup-pw"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="8자 이상, 영문·숫자·특수문자 조합"
                  minLength={8}
                  required
                />
              </div>
              <Button type="submit" size="lg" className="h-10 w-full" disabled={pending !== null}>
                {pending === 'local' && <Loader2 className="animate-spin" />}
                회원가입
              </Button>
            </form>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  )
}
