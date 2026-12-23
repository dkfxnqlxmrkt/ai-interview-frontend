import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { ArrowLeft, CircleAlert, CircleCheck, Loader2 } from 'lucide-react'
import { confirmEmailVerification, googleLoginUrl, requestEmailVerification } from '@/api/auth'
import { errorMessage, hasErrorCode, isApiError } from '@/api/errors'
import { useAuth } from '@/auth/auth-context'
import { isSignupLoginFailedError, SIGNUP_LOGIN_FAILED_MESSAGE } from '@/auth/signup-error'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { FindLoginIdForm, PasswordResetForm } from '@/components/login/account-recovery'
import { AuthField, PasswordField } from '@/components/login/auth-field'
import { EmailVerification } from '@/components/login/email-verification'
import { GoogleIcon } from '@/components/login/google-icon'
import {
  ACCOUNT_LOCKED_MESSAGE,
  oauthErrorMessage,
  redirectTargetFrom,
  savePostLoginRedirect,
} from '@/components/login/login-redirect'

type AuthTab = 'login' | 'signup'

/** 로그인·가입 탭, 아이디 찾기, 비밀번호 찾기 (5-1 문서 3-1) */
type AuthView = 'auth' | 'find-id' | 'reset-password'

const HEADERS: Record<AuthTab | Exclude<AuthView, 'auth'>, { title: string; description: string }> = {
  login: { title: '로그인', description: '로그인하고 AI 모의 면접을 시작하세요.' },
  signup: { title: '계정 만들기', description: '1분이면 첫 모의 면접을 시작할 수 있어요.' },
  'find-id': { title: '아이디 찾기', description: '가입할 때 쓴 이메일로 인증 코드를 받아 아이디를 확인하세요.' },
  'reset-password': { title: '비밀번호 찾기', description: '아이디와 가입 이메일로 인증한 뒤 새 비밀번호를 정하세요.' },
}

const PASSWORD_RESET_MESSAGE = '비밀번호를 바꿨습니다. 다른 기기에서도 로그아웃됩니다. 새 비밀번호로 로그인해 주세요.'

type FormAlert = {
  title: string
  message: string
  traceId: string | null
}

type FieldErrors = Partial<Record<string, string>>

const LOGIN_FIELDS = ['loginId', 'password'] as const
const SIGNUP_FIELDS = ['name', 'loginId', 'email', 'password'] as const

/** 서버 에러를 폼 상단 안내와 필드 에러로 나눈다 */
function toFormErrors(
  error: unknown,
  fields: readonly string[],
): { alert: FormAlert | null; fieldErrors: FieldErrors } {
  if (hasErrorCode(error, 'INVALID_CREDENTIALS')) {
    return {
      alert: { title: '로그인에 실패했습니다', message: '아이디 또는 비밀번호가 올바르지 않습니다.', traceId: null },
      fieldErrors: {},
    }
  }
  if (hasErrorCode(error, 'ACCOUNT_LOCKED')) {
    return { alert: { title: '계정이 잠겼습니다', message: ACCOUNT_LOCKED_MESSAGE, traceId: null }, fieldErrors: {} }
  }
  if (hasErrorCode(error, 'DUPLICATE_LOGIN_ID')) {
    return { alert: null, fieldErrors: { loginId: error.message || '이미 사용 중인 아이디입니다.' } }
  }
  if (hasErrorCode(error, 'DUPLICATE_EMAIL')) {
    return { alert: null, fieldErrors: { email: error.message || '이미 사용 중인 이메일입니다.' } }
  }
  if (hasErrorCode(error, 'EMAIL_NOT_VERIFIED')) {
    return {
      alert: null,
      fieldErrors: { email: '이메일 인증 후 30분이 지났습니다. 인증 코드를 다시 받아 주세요.' },
    }
  }
  if (hasErrorCode(error, 'INVALID_INPUT')) {
    const fieldErrors: FieldErrors = {}
    const unknown: string[] = []
    for (const fe of error.fieldErrors) {
      if (fields.includes(fe.field)) fieldErrors[fe.field] ??= fe.message
      else unknown.push(fe.message)
    }
    // 폼에 없는 필드의 에러나 fieldErrors가 비어 있으면 상단에 보여준다
    const hasFieldError = Object.keys(fieldErrors).length > 0
    const alert =
      unknown.length > 0 || !hasFieldError
        ? { title: '입력값을 확인해 주세요', message: unknown.join(' ') || error.message, traceId: error.traceId }
        : null
    return { alert, fieldErrors }
  }
  return {
    alert: {
      title: '요청을 처리하지 못했습니다',
      message: errorMessage(error),
      traceId: isApiError(error) ? error.traceId : null,
    },
    fieldErrors: {},
  }
}

function readField(form: FormData, name: string): string {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

export function AuthCard() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const { loginWithPassword, signup } = useAuth()

  const [tab, setTab] = useState<AuthTab>('login')
  const [view, setView] = useState<AuthView>('auth')
  /** 아이디 찾기에서 비밀번호 찾기로 넘어갈 때 미리 채울 아이디 */
  const [resetLoginId, setResetLoginId] = useState('')
  const [pending, setPending] = useState<'google' | 'local' | null>(null)
  const [formAlert, setFormAlert] = useState<FormAlert | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  // 로그인 탭 안내(가입은 됐지만 자동 로그인만 실패, 비밀번호 재설정 완료)와 미리 채울 아이디
  // (안내는 다음 제출·탭 전환 때 지우고, 미리 채운 아이디는 유지한다. seq가 바뀌면 입력을 다시 마운트해 값을 채운다)
  const [loginNotice, setLoginNotice] = useState<string | null>(null)
  const [loginIdPrefill, setLoginIdPrefill] = useState({ loginId: '', seq: 0 })
  const [focusLoginPassword, setFocusLoginPassword] = useState(false)
  // 가입은 이 이메일로 인증을 마친 뒤에만 보낸다 (3-2 문서 1-6)
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null)
  // 가입 비밀번호와 확인 값. 확인 값은 화면에서만 비교하고 서버로 보내지 않는다 (5-1 문서 3-1)
  const [signupPassword, setSignupPassword] = useState({ value: '', confirm: '' })
  // 로그인 상태 유지 (기본 해제). 일반 로그인·가입 후 자동 로그인·Google 로그인이 같이 쓴다 (5-1 문서 3-1)
  const [rememberMe, setRememberMe] = useState(false)
  const loginPasswordRef = useRef<HTMLInputElement>(null)

  const oauthError = searchParams.get('error')
  const redirectTarget = redirectTargetFrom(location.state)

  // Google 로그인 페이지에서 뒤로 가기로 돌아오면(bfcache) 로딩 표시를 풀어 준다
  useEffect(() => {
    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) setPending(null)
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => window.removeEventListener('pageshow', handlePageShow)
  }, [])

  // 로그인 탭으로 전환된 뒤 비밀번호 입력에 포커스한다
  useEffect(() => {
    if (!focusLoginPassword || tab !== 'login' || view !== 'auth') return
    loginPasswordRef.current?.focus()
    setFocusLoginPassword(false)
  }, [focusLoginPassword, tab, view])

  function clearErrors() {
    setFormAlert(null)
    setFieldErrors({})
    setLoginNotice(null)
    if (oauthError !== null) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.delete('error')
          return next
        },
        { replace: true, state: location.state },
      )
    }
  }

  function clearFieldError(name: string) {
    if (fieldErrors[name] === undefined) return
    setFieldErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  function handleTabChange(next: AuthTab) {
    setTab(next)
    // 탭을 바꾸면 가입 폼 입력이 사라지므로 인증도 다시 한다
    setVerifiedEmail(null)
    setSignupPassword({ value: '', confirm: '' })
    setFormAlert(null)
    setFieldErrors({})
    setLoginNotice(null)
  }

  function openView(next: AuthView) {
    handleTabChange('login')
    setView(next)
  }

  /** 아이디 찾기·비밀번호 재설정을 마치고 로그인 탭으로 돌아간다 */
  function backToLogin(loginId: string, notice: string | null) {
    openView('auth')
    setLoginNotice(notice)
    if (loginId !== '') {
      setLoginIdPrefill((prev) => ({ loginId, seq: prev.seq + 1 }))
      setFocusLoginPassword(true)
    }
  }

  function startGoogleLogin() {
    clearErrors()
    setPending('google')
    savePostLoginRedirect(redirectTarget, rememberMe)
    window.location.assign(googleLoginUrl())
  }

  async function runAuth(action: () => Promise<unknown>, fields: readonly string[]) {
    clearErrors()
    setPending('local')
    try {
      await action()
      navigate(redirectTarget, { replace: true })
    } catch (error) {
      if (isSignupLoginFailedError(error)) {
        // 가입은 완료됐으므로 가입 폼 에러 대신 로그인 탭으로 안내한다
        handleTabChange('login')
        setLoginNotice(SIGNUP_LOGIN_FAILED_MESSAGE)
        setLoginIdPrefill((prev) => ({ loginId: error.loginId, seq: prev.seq + 1 }))
        setFocusLoginPassword(true)
        setPending(null)
        return
      }
      // 인증 유효 시간(30분)이 지났으면 다시 인증하게 한다
      if (hasErrorCode(error, 'EMAIL_NOT_VERIFIED')) setVerifiedEmail(null)
      const { alert, fieldErrors: next } = toFormErrors(error, fields)
      setFormAlert(alert)
      setFieldErrors(next)
      setPending(null)
    }
  }

  function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    void runAuth(
      () => loginWithPassword(readField(form, 'loginId'), readField(form, 'password'), rememberMe),
      LOGIN_FIELDS,
    )
  }

  function handleSignup(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    void runAuth(
      () =>
        signup(
          {
            name: readField(form, 'name'),
            loginId: readField(form, 'loginId'),
            email: verifiedEmail ?? readField(form, 'email'),
            password: signupPassword.value,
          },
          rememberMe,
        ),
      SIGNUP_FIELDS,
    )
  }

  /** 필드 공통 속성: 서버 에러 표시 + 입력하면 해당 에러 지우기 */
  function fieldProps(formKey: AuthTab, name: string) {
    return {
      id: `${formKey}-${name}`,
      name,
      error: fieldErrors[name],
      onChange: () => clearFieldError(name),
      disabled: pending !== null,
    }
  }

  const busy = pending !== null
  // 확인 칸이 비어 있으면 안내하지 않는다. 그대로 제출하면 브라우저 필수 입력 검사가 막는다
  const passwordMismatch = signupPassword.confirm !== '' && signupPassword.confirm !== signupPassword.value
  const header = HEADERS[view === 'auth' ? tab : view]

  const googleButton = (
    <Button
      size="lg"
      variant="outline"
      className="h-11 w-full gap-2.5 border-primary/30 text-base font-medium shadow-sm"
      onClick={startGoogleLogin}
      disabled={busy}
      aria-busy={pending === 'google' || undefined}
    >
      {pending === 'google' ? (
        <Loader2 className="size-5 animate-spin" aria-hidden="true" />
      ) : (
        <GoogleIcon className="size-5" />
      )}
      {pending === 'google' ? 'Google로 이동 중...' : 'Google로 계속하기'}
    </Button>
  )

  // 로그인·가입 폼과 아이디 찾기의 Google 버튼 옆에 둔다. 선택값은 모두 같이 쓴다
  const rememberMeCheckbox = (
    <label className="flex items-center gap-2 self-start text-sm">
      <input
        type="checkbox"
        className="size-4 accent-primary"
        checked={rememberMe}
        onChange={(e) => setRememberMe(e.target.checked)}
        disabled={busy}
      />
      로그인 상태 유지
    </label>
  )

  return (
    <Card className="w-full max-w-md justify-self-center shadow-xl shadow-primary/5 max-lg:order-first lg:justify-self-end">
      <CardHeader>
        <CardTitle className="text-xl">{header.title}</CardTitle>
        <CardDescription>{header.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {view !== 'auth' ? (
          <>
            {view === 'find-id' ? (
              <FindLoginIdForm
                onLogin={(loginId) => backToLogin(loginId, null)}
                onResetPassword={(loginId) => {
                  setResetLoginId(loginId)
                  setView('reset-password')
                }}
                googleButton={
                  <>
                    {googleButton}
                    {rememberMeCheckbox}
                  </>
                }
              />
            ) : (
              <PasswordResetForm
                initialLoginId={resetLoginId}
                onDone={(loginId) => backToLogin(loginId, PASSWORD_RESET_MESSAGE)}
              />
            )}
            <Button variant="ghost" className="self-start" onClick={() => backToLogin('', null)} disabled={busy}>
              <ArrowLeft aria-hidden="true" />
              로그인으로 돌아가기
            </Button>
          </>
        ) : (
          <>
            {oauthError !== null && (
              <Alert variant="destructive">
                <CircleAlert aria-hidden="true" />
                <AlertTitle>Google 로그인 실패</AlertTitle>
                <AlertDescription>{oauthErrorMessage(oauthError)}</AlertDescription>
              </Alert>
            )}

            <Tabs value={tab} onValueChange={(v) => handleTabChange(v as AuthTab)}>
              <TabsList className="w-full">
                <TabsTrigger value="login" disabled={busy}>
                  로그인
                </TabsTrigger>
                <TabsTrigger value="signup" disabled={busy}>
                  회원가입
                </TabsTrigger>
              </TabsList>

              {formAlert && (
                <Alert variant="destructive" className="mt-4">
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

              <TabsContent value="login" className="flex flex-col gap-4 pt-4">
                {loginNotice && (
                  <Alert role="status">
                    <CircleCheck aria-hidden="true" className="text-primary" />
                    <AlertDescription>{loginNotice}</AlertDescription>
                  </Alert>
                )}
                <form
                  onSubmit={handleLogin}
                  className="flex flex-col gap-4"
                  aria-busy={pending === 'local' || undefined}
                >
                  <AuthField
                    {...fieldProps('login', 'loginId')}
                    label="아이디"
                    key={loginIdPrefill.seq}
                    defaultValue={loginIdPrefill.loginId}
                    autoComplete="username"
                    placeholder="아이디를 입력하세요"
                    required
                  />
                  <PasswordField
                    {...fieldProps('login', 'password')}
                    label="비밀번호"
                    ref={loginPasswordRef}
                    autoComplete="current-password"
                    placeholder="비밀번호를 입력하세요"
                    required
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {rememberMeCheckbox}
                    <div className="flex gap-1.5 text-sm text-muted-foreground">
                      <button
                        type="button"
                        className="underline-offset-2 hover:underline"
                        onClick={() => {
                          setResetLoginId('')
                          openView('find-id')
                        }}
                        disabled={busy}
                      >
                        아이디 찾기
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        className="underline-offset-2 hover:underline"
                        onClick={() => {
                          setResetLoginId('')
                          openView('reset-password')
                        }}
                        disabled={busy}
                      >
                        비밀번호 찾기
                      </button>
                    </div>
                  </div>
                  <Button type="submit" size="lg" className="h-10 w-full" disabled={busy}>
                    {pending === 'local' && <Loader2 className="animate-spin" aria-hidden="true" />}
                    {pending === 'local' ? '로그인 중...' : '로그인'}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="signup" className="pt-4">
                <form
                  onSubmit={handleSignup}
                  className="flex flex-col gap-4"
                  aria-busy={pending === 'local' || undefined}
                >
                  <AuthField
                    {...fieldProps('signup', 'name')}
                    label="이름"
                    autoComplete="name"
                    placeholder="홍길동"
                    required
                  />
                  <AuthField
                    {...fieldProps('signup', 'loginId')}
                    label="아이디"
                    autoComplete="username"
                    placeholder="영문, 숫자, _ 4~50자"
                    maxLength={50}
                    required
                  />
                  <EmailVerification
                    idPrefix="signup"
                    requestCode={(email) => requestEmailVerification({ email })}
                    confirmCode={(email, code) => confirmEmailVerification({ email, code })}
                    verifiedEmail={verifiedEmail}
                    onVerifiedChange={(email) => {
                      setVerifiedEmail(email)
                      // 다시 인증했으면 지난 가입 요청의 이메일 오류(EMAIL_NOT_VERIFIED 등)를 지운다
                      if (email !== null) clearFieldError('email')
                    }}
                    serverError={fieldErrors.email}
                    onEmailChange={() => clearFieldError('email')}
                    onGoLogin={() => handleTabChange('login')}
                    disabled={busy}
                  />
                  <PasswordField
                    {...fieldProps('signup', 'password')}
                    label="비밀번호"
                    autoComplete="new-password"
                    placeholder="8~64자"
                    minLength={8}
                    maxLength={64}
                    value={signupPassword.value}
                    onChange={(e) => {
                      const { value } = e.target
                      setSignupPassword((prev) => ({ ...prev, value }))
                      clearFieldError('password')
                    }}
                    required
                  />
                  <PasswordField
                    id="signup-passwordConfirm"
                    label="비밀번호 확인"
                    autoComplete="new-password"
                    placeholder="한 번 더 입력하세요"
                    maxLength={64}
                    value={signupPassword.confirm}
                    onChange={(e) => {
                      const { value } = e.target
                      setSignupPassword((prev) => ({ ...prev, confirm: value }))
                    }}
                    error={passwordMismatch ? '비밀번호가 일치하지 않습니다.' : undefined}
                    disabled={busy}
                    required
                  />
                  {rememberMeCheckbox}
                  <Button
                    type="submit"
                    size="lg"
                    className="h-10 w-full"
                    disabled={busy || verifiedEmail === null || passwordMismatch}
                    aria-describedby={verifiedEmail === null ? 'signup-verify-hint' : undefined}
                  >
                    {pending === 'local' && <Loader2 className="animate-spin" aria-hidden="true" />}
                    {pending === 'local' ? '가입 중...' : '가입하기'}
                  </Button>
                  {verifiedEmail === null && (
                    <p id="signup-verify-hint" className="text-center text-xs text-muted-foreground">
                      이메일 인증을 마치면 가입할 수 있어요.
                    </p>
                  )}
                </form>
              </TabsContent>
            </Tabs>

            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              또는
              <span className="h-px flex-1 bg-border" />
            </div>

            {googleButton}
          </>
        )}
      </CardContent>
    </Card>
  )
}
