import { useState } from 'react'
import { CircleAlert, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { errorMessage, hasErrorCode } from '@/api/errors'
import { changePassword } from '@/api/users'
import { useAuth } from '@/auth/auth-context'
import { AuthField } from '@/components/login/auth-field'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

type Field = 'currentPassword' | 'newPassword' | 'newPasswordConfirm'

function readField(form: FormData, name: Field): string {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}

/**
 * 마이페이지 비밀번호 변경 (PUT /api/v1/users/me/password, 5-1 문서 3-5).
 * 성공하면 현재 기기를 포함해 모든 Refresh Token이 폐기되므로 로그아웃하고 로그인 화면으로 보낸다(RequireAuth).
 */
export function PasswordChangeForm({ onCancel }: { onCancel: () => void }) {
  const { logout } = useAuth()
  const [pending, setPending] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({})

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const currentPassword = readField(form, 'currentPassword')
    const newPassword = readField(form, 'newPassword')
    if (newPassword !== readField(form, 'newPasswordConfirm')) {
      setFieldErrors({ newPasswordConfirm: '새 비밀번호가 일치하지 않습니다.' })
      return
    }
    setPending(true)
    setFormError(null)
    setFieldErrors({})
    try {
      await changePassword({ currentPassword, newPassword })
    } catch (error) {
      // INVALID_CURRENT_PASSWORD는 400이라 토큰 재발급을 타지 않는다
      if (hasErrorCode(error, 'INVALID_CURRENT_PASSWORD')) {
        setFieldErrors({ currentPassword: '현재 비밀번호가 올바르지 않습니다.' })
      } else if (hasErrorCode(error, 'ACCOUNT_LOCKED')) {
        setFormError('현재 비밀번호를 5회 연속 틀려 계정이 30분 동안 잠겼습니다. 30분 후 다시 시도해 주세요.')
      } else if (hasErrorCode(error, 'PASSWORD_NOT_SET')) {
        setFormError('Google로 가입한 계정은 비밀번호가 없어 바꿀 수 없습니다.')
      } else if (hasErrorCode(error, 'INVALID_INPUT')) {
        const next: Partial<Record<Field, string>> = {}
        for (const fe of error.fieldErrors) {
          if (fe.field === 'currentPassword' || fe.field === 'newPassword') next[fe.field] ??= fe.message
        }
        if (Object.keys(next).length > 0) setFieldErrors(next)
        else setFormError(error.message)
      } else {
        setFormError(errorMessage(error))
      }
      setPending(false)
      return
    }
    toast.success('비밀번호가 바뀌어 다시 로그인해 주세요.', {
      description: '다른 기기에서도 로그아웃되었습니다.',
      duration: 10_000,
    })
    // 서버가 이미 토큰을 폐기했다. 저장 토큰을 지우면 RequireAuth가 로그인 화면으로 보낸다
    await logout()
  }

  function fieldProps(name: Field) {
    return {
      id: `password-${name}`,
      name,
      type: 'password',
      error: fieldErrors[name],
      disabled: pending,
      required: true,
      onChange: () => setFieldErrors((prev) => (prev[name] === undefined ? prev : { ...prev, [name]: undefined })),
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => void handleSubmit(e)} aria-label="비밀번호 변경">
      {formError && (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}
      <AuthField {...fieldProps('currentPassword')} label="현재 비밀번호" autoComplete="current-password" />
      <AuthField
        {...fieldProps('newPassword')}
        label="새 비밀번호"
        autoComplete="new-password"
        placeholder="8~64자"
        minLength={8}
        maxLength={64}
      />
      <AuthField
        {...fieldProps('newPasswordConfirm')}
        label="새 비밀번호 확인"
        autoComplete="new-password"
        minLength={8}
        maxLength={64}
      />
      <p className="text-xs text-muted-foreground">바꾸면 이 기기를 포함한 모든 기기에서 로그아웃됩니다.</p>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {pending ? '바꾸는 중...' : '비밀번호 바꾸기'}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          취소
        </Button>
      </div>
    </form>
  )
}
