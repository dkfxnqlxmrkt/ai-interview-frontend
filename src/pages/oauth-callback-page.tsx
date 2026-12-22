import { useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { isApiError } from '@/api/errors'
import { useAuth } from '@/auth/auth-context'
import { FullPageLoading } from '@/components/require-auth'
import { consumePostLoginRedirect, oauthRememberMe } from '@/components/login/login-redirect'
import { OAuthLinkForm } from '@/components/login/oauth-link-form'

/** 코드가 없거나 원인을 알 수 없는 실패 */
const FALLBACK_ERROR = 'OAUTH2_LOGIN_FAILED'

function loginErrorPath(code: string): string {
  return `/login?${new URLSearchParams({ error: code }).toString()}`
}

/**
 * Google 로그인 콜백 (/oauth2/callback). 화면 없이 일회용 코드를 토큰으로 바꾸고 이동한다.
 * 성공·실패 모두 replace 이동이라 URL의 code가 기록에 남지 않는다.
 * ?linkToken=이면 기존 계정 비밀번호 확인 화면을 보여준다 (3-2 문서 1-7).
 */
export function OAuthCallbackPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { completeOAuthLogin } = useAuth()
  // StrictMode effect 이중 실행에도 교환을 한 번만 시작한다 (auth 모듈도 코드별 단일 교환을 보장)
  const startedRef = useRef(false)

  const code = searchParams.get('code')
  const error = searchParams.get('error')
  const linkToken = error ? null : searchParams.get('linkToken')

  useEffect(() => {
    if (startedRef.current || linkToken) return
    startedRef.current = true

    if (error) {
      navigate(loginErrorPath(error), { replace: true })
      return
    }
    if (!code) {
      navigate(loginErrorPath(FALLBACK_ERROR), { replace: true })
      return
    }
    completeOAuthLogin(code, oauthRememberMe()).then(
      () => navigate(consumePostLoginRedirect(), { replace: true }),
      (e: unknown) => navigate(loginErrorPath(isApiError(e) ? e.code : FALLBACK_ERROR), { replace: true }),
    )
  }, [code, error, linkToken, completeOAuthLogin, navigate])

  if (linkToken) {
    return (
      <>
        <title>Google 계정 연결 | ai-interview</title>
        <OAuthLinkForm linkToken={linkToken} />
      </>
    )
  }

  return (
    <>
      <title>로그인 처리 중 | ai-interview</title>
      <FullPageLoading label="로그인 처리 중..." />
    </>
  )
}
