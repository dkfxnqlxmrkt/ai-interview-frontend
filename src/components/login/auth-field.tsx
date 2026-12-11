import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

type AuthFieldProps = Omit<React.ComponentProps<typeof Input>, 'id'> & {
  id: string
  label: string
  /** 서버 검증 에러 문구. 있으면 입력 아래에 표시하고 aria-invalid로 알린다 */
  error?: string
}

/** 레이블 + 입력 + 필드 에러 묶음 */
export function AuthField({ id, label, error, ...inputProps }: AuthFieldProps) {
  const errorId = `${id}-error`
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        {...inputProps}
      />
      {error && (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
