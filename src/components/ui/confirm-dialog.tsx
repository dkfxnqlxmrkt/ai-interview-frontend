import { AlertDialog } from '@base-ui/react/alert-dialog'
import { Button } from '@/components/ui/button'

type Props = {
  open: boolean
  /** 취소 버튼이나 Esc로 닫을 때 호출한다 (바깥을 눌러도 닫히지 않는다) */
  onCancel: () => void
  onConfirm: () => void
  title: string
  description: string
  confirmLabel: string
  /** 설명과 버튼 사이에 넣는 내용 (예: 확인 입력란) */
  children?: React.ReactNode
  /** 지금은 확인할 수 없는 상태. 포커스는 버튼에 남는다 */
  confirmDisabled?: boolean
  destructive?: boolean
}

/** 확인·취소를 묻는 모달. 열리면 첫 입력란(없으면 취소 버튼)에 포커스가 가고, 닫으면 열기 전 요소로 돌아간다 */
export function ConfirmDialog({
  open,
  onCancel,
  onConfirm,
  title,
  description,
  confirmLabel,
  confirmDisabled = false,
  destructive = false,
  children,
}: Props) {
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel()
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/40 duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-2xl bg-popover p-5 text-popover-foreground shadow-lg ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95">
          <div className="flex flex-col gap-2">
            <AlertDialog.Title className="text-lg font-bold">{title}</AlertDialog.Title>
            <AlertDialog.Description className="text-sm leading-relaxed text-muted-foreground">
              {description}
            </AlertDialog.Description>
          </div>
          {children}
          <div className="flex justify-end gap-2">
            <AlertDialog.Close render={<Button variant="outline" size="lg" />}>취소</AlertDialog.Close>
            <Button
              variant={destructive ? 'destructive' : 'default'}
              size="lg"
              className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
              onClick={onConfirm}
              disabled={confirmDisabled}
              focusableWhenDisabled
            >
              {confirmLabel}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
