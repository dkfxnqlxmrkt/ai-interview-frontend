import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

type AuthFieldProps = Omit<React.ComponentProps<typeof Input>, 'id'> & {
  id: string
  label: string
  /** 서버 검증 에러 문구. 있으면 입력 아래에 표시하고 aria-invalid로 알린다 */
  error?: string
}

/** 레이블 + 입력 + 필드 에러 묶음 */
export function AuthField({ id, label, error, children, ...inputProps }: AuthFieldProps) {
  const errorId = `${id}-error`
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          {...inputProps}
        />
        {children}
      </div>
      {error && (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

/** 보이기·숨기기 버튼이 있는 비밀번호 입력 (기본 숨김, 5-1 문서 3-1) */
export function PasswordField(props: Omit<AuthFieldProps, 'type' | 'className' | 'children'>) {
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeOff : Eye
  return (
    <AuthField
      {...props}
      type={visible ? 'text' : 'password'}
      // 보이는 동안(type=text) 맞춤법 검사 전송과 모바일 첫 글자 대문자 변환을 막는다
      spellCheck={false}
      autoCapitalize="none"
      // Edge가 기본으로 넣는 보이기 버튼은 숨긴다
      className="pr-10 [&::-ms-reveal]:hidden"
    >
      <button
        type="button"
        aria-label={`${props.label} ${visible ? '숨기기' : '보이기'}`}
        aria-controls={props.id}
        onClick={() => setVisible((prev) => !prev)}
        disabled={props.disabled}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
      >
        <Icon className="size-4" aria-hidden="true" />
      </button>
    </AuthField>
  )
}
