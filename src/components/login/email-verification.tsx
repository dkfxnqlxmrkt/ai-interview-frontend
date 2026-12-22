import { useEffect, useRef, useState } from 'react'
import { CircleCheck, Loader2 } from 'lucide-react'
import { errorMessage, hasErrorCode } from '@/api/errors'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAnswerTimer } from '@/hooks/use-answer-timer'

/** 3-2 문서 1-6·1-8: 재발송 간격 60초, 코드 유효 10분 (가입·아이디 찾기·비밀번호 재설정 같음) */
const RESEND_INTERVAL_SEC = 60
const CODE_TTL_SEC = 600
const CODE_PATTERN = /^[0-9]{6}$/

const noop = () => {}

type EmailError = { message: string; duplicate?: boolean }

type EmailVerificationProps = {
  /** 입력 id 접두어 (예: signup → signup-email, signup-code) */
  idPrefix: string
  /** 코드 메일 요청 */
  requestCode: (email: string) => Promise<void>
  /** 코드 확인. 성공하면 onVerifiedChange(email, code)를 부른다 */
  confirmCode: (email: string, code: string) => Promise<void>
  /** 인증을 마친 이메일. 없으면 null */
  verifiedEmail: string | null
  /** 확인 성공 때 이메일과 확인한 코드, 인증 후 이메일을 바꾸면 null */
  onVerifiedChange: (email: string | null, code: string) => void
  /** 코드를 보낸 뒤 코드 입력란 아래 안내. 기본: 메일로 받은 6자리 코드를 입력하세요. */
  sentMessage?: string
  /** 1분 안에 다시 요청(429)했을 때 안내. 가입 여부를 숨기는 흐름은 보냈다고 단정하지 않는 문구를 넘긴다 */
  tooFrequentMessage?: string
  /** 부모 요청의 이메일 오류 (가입: DUPLICATE_EMAIL, EMAIL_NOT_VERIFIED, INVALID_INPUT) */
  serverError?: string
  /** 이메일을 고칠 때 부모 요청의 이메일 오류를 지운다 */
  onEmailChange?: () => void
  /** 이미 가입된 이메일(DUPLICATE_EMAIL, 가입만)이면 로그인 탭으로 안내한다 */
  onGoLogin?: () => void
  /** false면 코드 받기를 막는다 (비밀번호 찾기: 아이디를 먼저 입력). 기본 true */
  canSend?: boolean
  disabled: boolean
}

function formatMinSec(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
}

/**
 * 이메일 입력 + 6자리 코드 요청·확인 (5-1 문서 3-1). 가입·아이디 찾기·비밀번호 찾기가 같이 쓴다.
 * 입력 name은 email이라 부모 폼의 FormData로 그대로 읽힌다.
 */
export function EmailVerification({
  idPrefix,
  requestCode,
  confirmCode: confirm,
  verifiedEmail,
  onVerifiedChange,
  sentMessage = '메일로 받은 6자리 코드를 입력하세요.',
  tooFrequentMessage = '이미 보낸 인증 코드가 있습니다. 받은 코드를 입력하거나 잠시 뒤에 다시 받아 주세요.',
  serverError,
  onEmailChange,
  onGoLogin,
  canSend = true,
  disabled,
}: EmailVerificationProps) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  /** 코드를 보낸 시각 (performance.now 기준 ms). 보낸 적이 없으면 null */
  const [sentAt, setSentAt] = useState<number | null>(null)
  const [pending, setPending] = useState<'send' | 'confirm' | null>(null)
  const [emailError, setEmailError] = useState<EmailError | null>(null)
  const [codeError, setCodeError] = useState<string | null>(null)
  /** 오류가 아닌 코드 안내 (재요청 간격 안이라 이미 보낸 코드를 쓰라는 안내) */
  const [codeNotice, setCodeNotice] = useState<string | null>(null)
  // 요청 중 탭을 바꿔 이 입력이 사라지면, 늦게 온 응답으로 인증 상태를 바꾸지 않는다
  const mountedRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // 인증 후 이메일을 바꾸면 handleEmailChange가 null로 돌린다
  const verified = verifiedEmail !== null
  const sent = sentAt !== null
  const counting = sent && !verified
  const { remainingSec: resendSec } = useAnswerTimer({
    deadline: (sentAt ?? 0) + RESEND_INTERVAL_SEC * 1000,
    limitSec: RESEND_INTERVAL_SEC,
    running: counting,
    onExpire: noop,
  })
  const { remainingSec: codeSec } = useAnswerTimer({
    deadline: (sentAt ?? 0) + CODE_TTL_SEC * 1000,
    limitSec: CODE_TTL_SEC,
    running: counting,
    onExpire: noop,
  })
  const expired = sent && codeSec === 0
  const busy = disabled || pending !== null

  function handleEmailChange(e: React.ChangeEvent<HTMLInputElement>) {
    setEmail(e.target.value)
    // 코드는 보낸 이메일에만 쓸 수 있으므로 이메일을 바꾸면 처음부터 다시 인증한다
    setSentAt(null)
    setCode('')
    setEmailError(null)
    setCodeError(null)
    setCodeNotice(null)
    if (verifiedEmail !== null) onVerifiedChange(null, '')
    onEmailChange?.()
  }

  async function sendCode() {
    const target = email.trim()
    if (target === '') {
      setEmailError({ message: '이메일을 입력해 주세요.' })
      return
    }
    setPending('send')
    setEmailError(null)
    setCodeError(null)
    setCodeNotice(null)
    try {
      await requestCode(target)
      if (!mountedRef.current) return
      setSentAt(performance.now())
      setCode('')
    } catch (error) {
      if (!mountedRef.current) return
      if (hasErrorCode(error, 'DUPLICATE_EMAIL')) {
        setEmailError({ message: '이미 가입된 이메일입니다. 로그인해 주세요.', duplicate: true })
      } else if (hasErrorCode(error, 'EMAIL_VERIFICATION_TOO_FREQUENT')) {
        // 1분 안에 이미 보낸 코드가 있다. 받은 코드를 입력할 수 있게 하고, Retry-After(남은 초)로 보낸 시각을 되짚어
        // 재발송 대기와 코드 유효 시간을 서버와 맞춘다. 헤더가 없으면 지금 보낸 것으로 본다(60초)
        const waitSec = error.retryAfterSec ?? RESEND_INTERVAL_SEC
        setSentAt(performance.now() - (RESEND_INTERVAL_SEC - waitSec) * 1000)
        setCodeNotice(tooFrequentMessage)
      } else if (hasErrorCode(error, 'EMAIL_SEND_FAILED')) {
        setEmailError({ message: '인증 메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.' })
      } else if (hasErrorCode(error, 'INVALID_INPUT')) {
        setEmailError({ message: error.fieldErrors[0]?.message ?? error.message })
      } else {
        setEmailError({ message: errorMessage(error) })
      }
    } finally {
      setPending(null)
    }
  }

  async function confirmCode() {
    const target = email.trim()
    setPending('confirm')
    setCodeError(null)
    try {
      await confirm(target, code)
      if (mountedRef.current) onVerifiedChange(target, code)
    } catch (error) {
      if (!mountedRef.current) return
      if (hasErrorCode(error, 'INVALID_VERIFICATION_CODE')) {
        setCodeError('인증 코드가 올바르지 않습니다. 다시 확인해 주세요.')
      } else if (hasErrorCode(error, 'VERIFICATION_CODE_EXPIRED')) {
        setCodeError('인증 코드가 만료되었습니다. 코드를 다시 받아 주세요.')
      } else if (hasErrorCode(error, 'VERIFICATION_ATTEMPTS_EXCEEDED')) {
        setCodeError('인증 코드를 5회 틀렸습니다. 코드를 다시 받아 주세요.')
        setCode('')
      } else if (hasErrorCode(error, 'INVALID_INPUT')) {
        setCodeError('인증 코드는 숫자 6자리입니다.')
      } else {
        setCodeError(errorMessage(error))
      }
    } finally {
      setPending(null)
    }
  }

  const shownEmailError = emailError?.message ?? serverError
  const emailErrorId = `${idPrefix}-email-error`
  const codeHelpId = `${idPrefix}-code-help`
  const sendLabel = !sent ? '인증 코드 받기' : resendSec > 0 ? `다시 받기 (${resendSec}초)` : '다시 받기'

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${idPrefix}-email`}>이메일</Label>
        <div className="flex gap-2">
          <Input
            id={`${idPrefix}-email`}
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            value={email}
            onChange={handleEmailChange}
            // 요청 중에 이메일을 바꾸면 응답이 다른 이메일에 적용되므로 잠근다
            disabled={busy}
            aria-invalid={shownEmailError ? true : undefined}
            aria-describedby={shownEmailError ? emailErrorId : undefined}
          />
          {verified ? (
            <span className="flex shrink-0 items-center gap-1 px-2 text-sm font-medium text-primary" role="status">
              <CircleCheck className="size-4" aria-hidden="true" />
              인증 완료
            </span>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="shrink-0"
              onClick={() => void sendCode()}
              disabled={busy || !canSend || (sent && resendSec > 0)}
            >
              {pending === 'send' && <Loader2 className="animate-spin" aria-hidden="true" />}
              {sendLabel}
            </Button>
          )}
        </div>
        {shownEmailError && (
          <p id={emailErrorId} className="text-xs text-destructive">
            {shownEmailError}{' '}
            {emailError?.duplicate && onGoLogin && (
              <button type="button" className="font-medium underline underline-offset-2" onClick={onGoLogin}>
                로그인하기
              </button>
            )}
          </p>
        )}
      </div>

      {sent && !verified && (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${idPrefix}-code`}>인증 코드</Label>
          <div className="flex gap-2">
            <Input
              id={`${idPrefix}-code`}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="숫자 6자리"
              maxLength={6}
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, ''))
                setCodeError(null)
              }}
              onKeyDown={(e) => {
                // 부모 폼이 제출되지 않게 Enter는 코드 확인으로 쓴다
                if (e.key !== 'Enter') return
                e.preventDefault()
                if (CODE_PATTERN.test(code) && !expired && !busy) void confirmCode()
              }}
              disabled={disabled}
              aria-invalid={codeError && !expired ? true : undefined}
              aria-describedby={codeHelpId}
            />
            <Button
              type="button"
              variant="outline"
              className="shrink-0"
              onClick={() => void confirmCode()}
              disabled={busy || expired || !CODE_PATTERN.test(code)}
            >
              {pending === 'confirm' && <Loader2 className="animate-spin" aria-hidden="true" />}
              확인
            </Button>
          </div>
          <p
            id={codeHelpId}
            className={codeError || expired ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}
          >
            {expired
              ? '인증 코드가 만료되었습니다. 코드를 다시 받아 주세요.'
              : (codeError ?? `${codeNotice ?? sentMessage} 남은 시간 ${formatMinSec(codeSec)}`)}
          </p>
        </div>
      )}
    </div>
  )
}
