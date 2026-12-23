import { useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { withdraw } from '@/api/auth'
import { errorMessage, hasErrorCode } from '@/api/errors'
import type { UserResponse } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { AuthField } from '@/components/login/auth-field'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'

/**
 * 계정 설정의 회원 탈퇴 (POST /api/v1/users/me/withdrawal, 5-1 문서 3-6).
 * 성공하면 토큰이 지워져 RequireAuth가 로그인 화면으로 보낸다.
 */
export function WithdrawalSection({ user }: { user: UserResponse }) {
  const { logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [pending, setPending] = useState(false)
  const [fieldError, setFieldError] = useState<string>()
  const [formError, setFormError] = useState<string | null>(null)

  function openDialog() {
    setValue('')
    setFieldError(undefined)
    setFormError(null)
    setOpen(true)
  }

  async function submit() {
    if (pending || value === '') return
    setPending(true)
    setFieldError(undefined)
    setFormError(null)
    try {
      await withdraw(user.hasPassword ? { currentPassword: value } : { email: value })
      toast.success('회원 탈퇴가 끝났습니다.', {
        description: '계정과 면접 기록을 모두 삭제했습니다.',
        duration: 10_000,
      })
    } catch (error) {
      if (hasErrorCode(error, 'INVALID_CURRENT_PASSWORD')) {
        setFieldError('현재 비밀번호가 올바르지 않습니다.')
      } else if (hasErrorCode(error, 'EMAIL_MISMATCH')) {
        setFieldError('가입한 이메일과 다릅니다. 대소문자까지 그대로 입력해 주세요.')
      } else if (hasErrorCode(error, 'ACCOUNT_LOCKED')) {
        setFormError('비밀번호를 5회 연속 틀려 계정이 30분 동안 잠겼습니다. 30분 후 다시 시도해 주세요.')
      } else if (hasErrorCode(error, 'USER_NOT_FOUND')) {
        toast.info('이미 탈퇴한 계정입니다.')
        await logout()
      } else {
        setFormError(errorMessage(error))
      }
    }
    setPending(false)
  }

  return (
    <div className="flex justify-end border-t pt-4">
      <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={openDialog}>
        회원 탈퇴
      </Button>
      <ConfirmDialog
        open={open}
        onCancel={() => {
          // 보낸 탈퇴 요청은 취소할 수 없으므로 결과가 나올 때까지 닫지 않는다
          if (!pending) setOpen(false)
        }}
        onConfirm={() => void submit()}
        title="정말 탈퇴할까요?"
        description="계정과 아래 기록이 바로 모두 삭제되며 되돌릴 수 없습니다."
        confirmLabel={pending ? '탈퇴하는 중...' : '탈퇴하기'}
        confirmDisabled={pending || value === ''}
        destructive
      >
        <ul className="list-disc pl-5 text-sm" aria-label="삭제되는 내용">
          <li>면접과 답변</li>
          <li>리포트</li>
          <li>알림</li>
          <li>Google 연동</li>
        </ul>
        <form
          aria-label="회원 탈퇴"
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          {formError && (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}
          {!user.hasPassword && (
            <p className="text-sm">
              확인을 위해 가입한 이메일 <strong className="break-all">{user.email}</strong>을 입력해 주세요.
            </p>
          )}
          <AuthField
            id="withdrawal-confirm"
            label={user.hasPassword ? '현재 비밀번호' : '이메일'}
            type={user.hasPassword ? 'password' : 'email'}
            autoComplete={user.hasPassword ? 'current-password' : 'off'}
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setFieldError(undefined)
            }}
            error={fieldError}
            readOnly={pending}
          />
        </form>
      </ConfirmDialog>
    </div>
  )
}
