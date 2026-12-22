import { useState } from 'react'
import { useNavigate } from 'react-router'
import { CircleAlert, Loader2 } from 'lucide-react'
import { errorMessage, hasErrorCode, isApiError } from '@/api/errors'
import { useAuth } from '@/auth/auth-context'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { AuthField } from '@/components/login/auth-field'
import { ACCOUNT_LOCKED_MESSAGE, consumePostLoginRedirect, oauthRememberMe } from '@/components/login/login-redirect'

type FormAlert = { title: string; message: string; traceId: string | null }

function loginErrorPath(code: string): string {
  return `/login?${new URLSearchParams({ error: code }).toString()}`
}

/**
 * Google 계정 연결 비밀번호 확인 (5-1 문서 3-1, 3-2 문서 1-7).
 * 같은 이메일의 기존 계정이 있고 Gmail·회사용 계정이 아니면 콜백에 ?linkToken=이 온다.
 */
export function OAuthLinkForm({ linkToken }: { linkToken: string }) {
  const navigate = useNavigate()
  const { completeOAuthLink } = useAuth()
  const [pending, setPending] = useState(false)
  const [passwordError, setPasswordError] = useState<string | undefined>()
  const [formAlert, setFormAlert] = useState<FormAlert | null>(null)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const password = new FormData(e.currentTarget).get('password')
    setPending(true)
    setPasswordError(undefined)
    setFormAlert(null)
    try {
      await completeOAuthLink(linkToken, typeof password === 'string' ? password : '', oauthRememberMe())
      navigate(consumePostLoginRedirect(), { replace: true })
      return
    } catch (error) {
      if (hasErrorCode(error, 'INVALID_OAUTH2_LINK_TOKEN', 'DUPLICATE_EMAIL')) {
        // 이 토큰으로는 더 진행할 수 없다. 로그인 화면에서 원인을 안내한다
        navigate(loginErrorPath(error.code), { replace: true })
        return
      }
      if (hasErrorCode(error, 'INVALID_CREDENTIALS')) {
        setPasswordError('비밀번호가 올바르지 않습니다. 다시 입력해 주세요.')
      } else if (hasErrorCode(error, 'ACCOUNT_LOCKED')) {
        setFormAlert({ title: '계정이 잠겼습니다', message: ACCOUNT_LOCKED_MESSAGE, traceId: null })
      } else {
        setFormAlert({
          title: '요청을 처리하지 못했습니다',
          message: errorMessage(error),
          traceId: isApiError(error) ? error.traceId : null,
        })
      }
    }
    setPending(false)
  }

  return (
    <div className="flex flex-1 items-center justify-center px-4 py-10">
      <Card className="w-full max-w-md shadow-xl shadow-primary/5">
        <CardHeader>
          <CardTitle className="text-xl">
            <h1>Google 계정 연결</h1>
          </CardTitle>
          <CardDescription>
            이미 이 이메일로 가입한 계정이 있습니다. 기존 계정의 비밀번호를 입력하면 Google 계정을 연결합니다.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {formAlert && (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>{formAlert.title}</AlertTitle>
              <AlertDescription>
                <p>{formAlert.message}</p>
                {formAlert.traceId && (
                  <p className="font-mono text-xs text-muted-foreground">문의 코드: {formAlert.traceId}</p>
                )}
              </AlertDescription>
            </Alert>
          )}
          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4" aria-busy={pending || undefined}>
            <AuthField
              id="link-password"
              name="password"
              label="기존 계정 비밀번호"
              type="password"
              autoComplete="current-password"
              placeholder="비밀번호를 입력하세요"
              required
              autoFocus
              error={passwordError}
              onChange={() => setPasswordError(undefined)}
              disabled={pending}
            />
            <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
              {pending ? '연결 중...' : '연결하고 로그인'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              onClick={() => navigate('/login', { replace: true })}
              disabled={pending}
            >
              취소
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
