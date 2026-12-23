import { useCallback, useEffect, useRef, useState } from 'react'
import { CircleAlert, KeyRound, Link2, Loader2, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { errorMessage, hasErrorCode, isAbortError, isApiError, isRetryable } from '@/api/errors'
import type { OAuthConnection, UserResponse } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { PasswordChangeForm } from '@/components/account/password-change-form'
import { WithdrawalSection } from '@/components/account/withdrawal-section'
import { GoogleIcon } from '@/components/login/google-icon'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatDate } from '@/lib/date-format'
import {
  buildUpdateRequest,
  formatBirthDate,
  GENDER_OPTIONS,
  genderLabel,
  isProfileField,
  NAME_MAX_LENGTH,
  providerLabel,
  todayLocalDate,
  toFormValues,
  type ProfileField,
  type ProfileFieldErrors,
  type ProfileFormValues,
} from '@/lib/profile'
import { cn } from '@/lib/utils'

type ProfileState = { kind: 'loading' } | { kind: 'error'; error: unknown } | { kind: 'ready' }

/** 계정 설정(/account)의 내 프로필: 조회·수정(GET/PATCH /api/v1/users/me)과 소셜 연동 표시 */
export function ProfileSection() {
  // 사용자 정보의 원본은 인증 컨텍스트다. 진입할 때 서버 값으로 다시 맞추고(refreshUser), 표시는 컨텍스트 user로 한다
  const { user, refreshUser } = useAuth()
  const [state, setState] = useState<ProfileState>({ kind: 'loading' })
  const [editing, setEditing] = useState(false)
  const [changingPassword, setChangingPassword] = useState(false)
  const controllerRef = useRef<AbortController | null>(null)

  const load = useCallback(() => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    refreshUser({ signal: controller.signal }).then(
      () => {
        if (!controller.signal.aborted) setState({ kind: 'ready' })
      },
      (error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) setState({ kind: 'error', error })
      },
    )
  }, [refreshUser])

  useEffect(() => {
    load()
    return () => controllerRef.current?.abort()
  }, [load])

  function retry() {
    setState({ kind: 'loading' })
    load()
  }

  return (
    <section aria-labelledby="profile-heading" className="flex flex-col gap-5 rounded-2xl border bg-card p-5 md:p-6">
      <div className="flex items-center justify-between gap-4">
        <h2 id="profile-heading" className="text-lg font-bold">
          내 프로필
        </h2>
        {state.kind === 'ready' && user && !editing && !changingPassword && (
          <div className="flex gap-2">
            {/* Google로만 가입한 계정은 비밀번호가 없어 메뉴를 숨긴다 */}
            {user.hasPassword && (
              <Button variant="outline" size="sm" onClick={() => setChangingPassword(true)}>
                <KeyRound aria-hidden="true" />
                비밀번호 변경
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil aria-hidden="true" />
              수정
            </Button>
          </div>
        )}
      </div>

      {state.kind === 'loading' && (
        <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          프로필을 불러오는 중...
        </p>
      )}
      {state.kind === 'error' && (
        <div className="flex flex-col items-start gap-3" role="alert">
          <p className="flex items-center gap-2 font-medium">
            <CircleAlert className="size-4 text-destructive" aria-hidden="true" />
            프로필을 불러오지 못했습니다
          </p>
          <p className="text-sm text-muted-foreground">{errorMessage(state.error)}</p>
          <Button variant="outline" size="sm" onClick={retry}>
            다시 시도
          </Button>
        </div>
      )}
      {state.kind === 'ready' && user && (
        <div className="grid gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          {changingPassword ? (
            <PasswordChangeForm onCancel={() => setChangingPassword(false)} />
          ) : editing ? (
            <ProfileForm user={user} onCancel={() => setEditing(false)} onSaved={() => setEditing(false)} />
          ) : (
            <ProfileDetails user={user} />
          )}
          <OAuthConnections connections={user.oauthConnections} />
        </div>
      )}
      {state.kind === 'ready' && user && !editing && !changingPassword && <WithdrawalSection user={user} />}
    </section>
  )
}

function ProfileDetails({ user }: { user: UserResponse }) {
  const rows: { label: string; value: string; muted?: boolean }[] = [
    { label: '이름', value: user.name },
    { label: '이메일', value: user.email },
    { label: '전화번호', value: user.phoneNumber ?? '미입력', muted: user.phoneNumber === null },
    { label: '생년월일', value: formatBirthDate(user.birthDate), muted: user.birthDate === null },
    { label: '성별', value: genderLabel(user.gender), muted: user.gender === null },
    { label: '가입일', value: formatDate(user.createdAt) },
  ]
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm" aria-label="프로필 정보">
      {rows.map((row) => (
        <div key={row.label} className="contents">
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className={cn('font-medium break-all', row.muted && 'font-normal text-muted-foreground')}>{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function OAuthConnections({ connections }: { connections: OAuthConnection[] }) {
  return (
    <div className="flex flex-col gap-3 md:border-l md:pl-6">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold">
        <Link2 className="size-4 text-muted-foreground" aria-hidden="true" />
        소셜 연동
      </h3>
      {connections.length === 0 ? (
        <p className="text-sm text-muted-foreground">연동된 소셜 계정이 없습니다.</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="연동된 소셜 계정">
          {connections.map((c) => (
            <li
              key={`${c.provider}-${c.connectedAt}`}
              className="flex items-center gap-3 rounded-xl border bg-background px-3 py-2.5"
            >
              {c.provider === 'GOOGLE' ? (
                <GoogleIcon className="size-5" />
              ) : (
                <Link2 className="size-5 text-muted-foreground" aria-hidden="true" />
              )}
              <span className="flex-1 font-medium">{providerLabel(c.provider)}</span>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {formatDate(c.connectedAt)} 연동
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

type FormAlert = { title: string; message: string; traceId: string | null }

/** 저장 실패를 필드 에러와 폼 상단 안내로 나눈다 */
function toFormErrors(error: unknown): { alert: FormAlert | null; fieldErrors: ProfileFieldErrors } {
  if (hasErrorCode(error, 'DUPLICATE_PHONE_NUMBER')) {
    return { alert: null, fieldErrors: { phoneNumber: error.message || '이미 사용 중인 전화번호입니다.' } }
  }
  if (hasErrorCode(error, 'INVALID_INPUT')) {
    const fieldErrors: ProfileFieldErrors = {}
    const unknown: string[] = []
    for (const fe of error.fieldErrors) {
      if (isProfileField(fe.field)) fieldErrors[fe.field] ??= fe.message
      else unknown.push(fe.message)
    }
    const hasFieldError = Object.keys(fieldErrors).length > 0
    const alert =
      unknown.length > 0 || !hasFieldError
        ? { title: '입력값을 확인해 주세요', message: unknown.join(' ') || error.message, traceId: error.traceId }
        : null
    return { alert, fieldErrors }
  }
  return {
    alert: {
      title: '프로필을 저장하지 못했습니다',
      message: isRetryable(error) ? `${errorMessage(error)} 잠시 후 다시 저장해 주세요.` : errorMessage(error),
      traceId: isApiError(error) ? error.traceId : null,
    },
    fieldErrors: {},
  }
}

function ProfileForm({
  user,
  onCancel,
  onSaved,
}: {
  user: UserResponse
  onCancel: () => void
  /** 저장 성공. 화면 값은 인증 컨텍스트(updateProfile)가 바꾼다 */
  onSaved: () => void
}) {
  const { updateProfile } = useAuth()
  const [values, setValues] = useState<ProfileFormValues>(() => toFormValues(user))
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({})
  const [formAlert, setFormAlert] = useState<FormAlert | null>(null)
  const [saving, setSaving] = useState(false)
  // 같은 렌더 안의 연속 제출(Enter 연타)도 막도록 state와 별도로 둔다
  const savingRef = useRef(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  function change(field: ProfileField, value: string) {
    setValues((prev) => ({ ...prev, [field]: value }))
    setFieldErrors((prev) => (prev[field] === undefined ? prev : { ...prev, [field]: undefined }))
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (savingRef.current) return
    setFormAlert(null)
    const { request, errors } = buildUpdateRequest(user, values)
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }
    setFieldErrors({})
    if (Object.keys(request).length === 0) {
      onCancel()
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      await updateProfile(request)
      if (!mountedRef.current) return
      toast.success('프로필을 저장했습니다.')
      onSaved()
    } catch (error) {
      if (!mountedRef.current) return
      const next = toFormErrors(error)
      setFormAlert(next.alert)
      setFieldErrors(next.fieldErrors)
      setSaving(false)
    } finally {
      savingRef.current = false
    }
  }

  // "선택 안 함"을 고르면 등록된 성별을 지운다
  const genderOptions = [{ value: '', label: '선택 안 함' }, ...GENDER_OPTIONS]

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => void handleSubmit(e)} noValidate aria-label="프로필 수정">
      {formAlert && (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>{formAlert.title}</AlertTitle>
          <AlertDescription>
            {formAlert.message}
            {formAlert.traceId && <span className="block font-mono text-xs">추적 ID: {formAlert.traceId}</span>}
          </AlertDescription>
        </Alert>
      )}
      <FormField id="profile-name" label="이름" error={fieldErrors.name}>
        {(props) => (
          <Input
            {...props}
            value={values.name}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="name"
            onChange={(e) => change('name', e.target.value)}
            disabled={saving}
          />
        )}
      </FormField>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">이메일</span>
        <p className="text-sm text-muted-foreground">
          {user.email} <span className="text-xs">(변경할 수 없습니다)</span>
        </p>
      </div>
      <FormField id="profile-phone" label="전화번호" error={fieldErrors.phoneNumber} hint="숫자와 -로 9~20자">
        {(props) => (
          <Input
            {...props}
            type="tel"
            inputMode="tel"
            value={values.phoneNumber}
            placeholder="010-1234-5678"
            autoComplete="tel"
            onChange={(e) => change('phoneNumber', e.target.value)}
            disabled={saving}
          />
        )}
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="profile-birth" label="생년월일" error={fieldErrors.birthDate}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={values.birthDate}
              max={previousDay(todayLocalDate())}
              onChange={(e) => change('birthDate', e.target.value)}
              disabled={saving}
            />
          )}
        </FormField>
        <FormField id="profile-gender" label="성별" error={fieldErrors.gender}>
          {(props) => (
            <select
              {...props}
              value={values.gender}
              onChange={(e) => change('gender', e.target.value)}
              disabled={saving}
              className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30"
            >
              {genderOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          )}
        </FormField>
      </div>
      <p className="text-xs text-muted-foreground">전화번호·생년월일·성별은 비워 두고 저장하면 지워집니다.</p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
          취소
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 className="animate-spin" aria-hidden="true" />}
          저장
        </Button>
      </div>
    </form>
  )
}

type FieldControlProps = {
  id: string
  name: string
  'aria-invalid'?: true
  'aria-describedby'?: string
}

function FormField({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string
  label: string
  error?: string
  hint?: string
  children: (props: FieldControlProps) => React.ReactNode
}) {
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const describedBy = [error ? errorId : null, hint && !error ? hintId : null].filter(Boolean).join(' ')
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children({
        id,
        name: id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': describedBy || undefined,
      })}
      {error ? (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )
      )}
    </div>
  )
}

/** "YYYY-MM-DD"의 전날 (date 입력 max) */
function previousDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return todayLocalDate(new Date(y, m - 1, d - 1))
}
