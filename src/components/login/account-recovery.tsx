// 로그인 화면의 아이디 찾기·비밀번호 찾기 (5-1 문서 3-1, 3-2 문서 1-8)
import { useState, type ReactNode } from 'react'
import { CircleAlert, CircleCheck, Loader2 } from 'lucide-react'
import {
  completePasswordReset,
  confirmLoginIdRecovery,
  confirmPasswordReset,
  requestLoginIdRecovery,
  requestPasswordReset,
} from '@/api/auth'
import { errorMessage, hasErrorCode } from '@/api/errors'
import type { LoginIdRecoveryResponse } from '@/api/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { AuthField } from '@/components/login/auth-field'
import { EmailVerification } from '@/components/login/email-verification'

const noop = () => {}

// 코드 요청 응답은 가입 여부와 관계없이 같으므로 보냈다고 단정하지 않는다
const FIND_ID_SENT = '가입된 이메일이면 인증 코드를 보냈습니다. 메일이 오지 않으면 60초 뒤 다시 받아 주세요.'
const RESET_SENT = '아이디와 이메일이 맞으면 인증 코드를 보냈습니다. 메일이 오지 않으면 60초 뒤 다시 받아 주세요.'

function readField(form: FormData, name: string): string {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

type FindLoginIdFormProps = {
  /** 찾은 아이디로 로그인 탭에 간다 */
  onLogin: (loginId: string) => void
  /** 찾은 아이디로 비밀번호 찾기를 시작한다 */
  onResetPassword: (loginId: string) => void
  /** Google 전용 계정 안내에 보여줄 Google 로그인 버튼 */
  googleButton: ReactNode
}

/** 아이디 찾기: 이메일 → 코드 확인 → 아이디 표시 */
export function FindLoginIdForm({ onLogin, onResetPassword, googleButton }: FindLoginIdFormProps) {
  const [result, setResult] = useState<LoginIdRecoveryResponse | null>(null)

  if (result === null) {
    return (
      <EmailVerification
        idPrefix="find-id"
        requestCode={(email) => requestLoginIdRecovery({ email })}
        confirmCode={async (email, code) => setResult(await confirmLoginIdRecovery({ email, code }))}
        verifiedEmail={null}
        onVerifiedChange={noop}
        sentMessage={FIND_ID_SENT}
        tooFrequentMessage={FIND_ID_SENT}
        disabled={false}
      />
    )
  }

  // 아이디가 없는 계정은 Google로만 가입한 계정이다 (oauthProviders: ["GOOGLE"])
  const { loginId } = result
  if (loginId === null) {
    return (
      <div className="flex flex-col gap-4">
        <Alert role="status">
          <CircleCheck aria-hidden="true" className="text-primary" />
          <AlertDescription>Google로 가입한 계정입니다. Google로 로그인하세요.</AlertDescription>
        </Alert>
        {googleButton}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <Alert role="status">
        <CircleCheck aria-hidden="true" className="text-primary" />
        <AlertDescription>
          이 이메일로 가입한 아이디는 <strong className="font-mono text-foreground">{loginId}</strong>입니다.
        </AlertDescription>
      </Alert>
      <div className="flex gap-2">
        <Button className="h-10 flex-1" onClick={() => onLogin(loginId)}>
          로그인하기
        </Button>
        <Button variant="outline" className="h-10 flex-1" onClick={() => onResetPassword(loginId)}>
          비밀번호 찾기
        </Button>
      </div>
    </div>
  )
}

type PasswordResetFormProps = {
  /** 아이디 찾기에서 넘어오면 미리 채운다 */
  initialLoginId: string
  /** 새 비밀번호를 정했다. 아이디로 로그인 탭에 간다 */
  onDone: (loginId: string) => void
}

type ResetFieldErrors = Partial<Record<'newPassword' | 'newPasswordConfirm', string>>

/** 비밀번호 찾기: 아이디·이메일 → 코드 확인 → 새 비밀번호 */
export function PasswordResetForm({ initialLoginId, onDone }: PasswordResetFormProps) {
  const [loginId, setLoginId] = useState(initialLoginId)
  /** 코드를 요청한 아이디. 요청 뒤 입력을 고쳐도 재설정된 계정의 아이디로 로그인 탭을 채운다 */
  const [requestedLoginId, setRequestedLoginId] = useState('')
  /** 확인한 이메일과 코드. complete에 코드를 다시 보낸다 */
  const [verified, setVerified] = useState<{ email: string; code: string } | null>(null)
  const [pending, setPending] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<ResetFieldErrors>({})

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (verified === null) return
    const form = new FormData(e.currentTarget)
    const newPassword = readField(form, 'newPassword')
    if (newPassword !== readField(form, 'newPasswordConfirm')) {
      setFieldErrors({ newPasswordConfirm: '새 비밀번호가 일치하지 않습니다.' })
      return
    }
    setPending(true)
    setFormError(null)
    setFieldErrors({})
    try {
      await completePasswordReset({ email: verified.email, code: verified.code, newPassword })
      onDone(requestedLoginId)
    } catch (error) {
      if (hasErrorCode(error, 'VERIFICATION_CODE_EXPIRED', 'INVALID_VERIFICATION_CODE')) {
        // 확인 후 30분이 지났다. 코드 단계로 돌아가 다시 받게 한다
        setVerified(null)
        setFormError('인증 후 30분이 지났습니다. 인증 코드를 다시 받아 주세요.')
      } else if (hasErrorCode(error, 'INVALID_INPUT')) {
        setFieldErrors({ newPassword: error.fieldErrors[0]?.message ?? error.message })
      } else {
        setFormError(errorMessage(error))
      }
      setPending(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4" aria-busy={pending || undefined}>
      {formError && (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}
      <AuthField
        id="reset-loginId"
        name="loginId"
        label="아이디"
        autoComplete="username"
        placeholder="아이디를 입력하세요"
        maxLength={50}
        value={loginId}
        onChange={(e) => setLoginId(e.target.value)}
        // 인증을 마친 뒤에는 아이디를 바꾸지 않는다 (코드는 아이디·이메일이 맞을 때만 갔다)
        disabled={pending || verified !== null}
        required
      />
      <EmailVerification
        idPrefix="reset"
        requestCode={async (email) => {
          const target = loginId.trim()
          await requestPasswordReset({ loginId: target, email })
          setRequestedLoginId(target)
        }}
        confirmCode={(email, code) => confirmPasswordReset({ email, code })}
        verifiedEmail={verified?.email ?? null}
        onVerifiedChange={(email, code) => {
          setVerified(email === null ? null : { email, code })
          setFormError(null)
        }}
        sentMessage={RESET_SENT}
        tooFrequentMessage={RESET_SENT}
        canSend={loginId.trim() !== ''}
        disabled={pending}
      />
      {verified !== null && (
        <>
          <AuthField
            id="reset-newPassword"
            name="newPassword"
            label="새 비밀번호"
            type="password"
            autoComplete="new-password"
            placeholder="8~64자"
            minLength={8}
            maxLength={64}
            error={fieldErrors.newPassword}
            disabled={pending}
            required
          />
          <AuthField
            id="reset-newPasswordConfirm"
            name="newPasswordConfirm"
            label="새 비밀번호 확인"
            type="password"
            autoComplete="new-password"
            placeholder="한 번 더 입력하세요"
            minLength={8}
            maxLength={64}
            error={fieldErrors.newPasswordConfirm}
            disabled={pending}
            required
          />
          <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
            {pending ? '바꾸는 중...' : '비밀번호 바꾸기'}
          </Button>
        </>
      )}
    </form>
  )
}
