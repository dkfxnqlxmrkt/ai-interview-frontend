import { useNavigate } from 'react-router'
import { RadioTower } from 'lucide-react'
import { toast } from 'sonner'
import { useApp } from '@/components/app-context'

export function SseTestButton() {
  const navigate = useNavigate()
  const { pushReportNotification } = useApp()

  function simulateSseEvent() {
    const notification = pushReportNotification()
    toast.success('면접 리포트가 완성되었습니다.', {
      description: 'AI 코칭 리포트를 지금 확인할 수 있어요.',
      duration: 8000,
      action: {
        label: '보러가기 →',
        onClick: () => navigate(notification.href),
      },
    })
  }

  return (
    <button
      type="button"
      onClick={simulateSseEvent}
      className="fixed right-4 bottom-4 z-40 flex items-center gap-2 rounded-full border border-dashed border-primary/40 bg-card px-4 py-2.5 text-sm font-medium text-primary shadow-lg shadow-primary/10 transition-colors hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <RadioTower className="size-4" aria-hidden="true" />
      <span className="hidden sm:inline">SSE 리포트 완료 알림 테스트</span>
      <span className="sm:hidden">SSE 테스트</span>
    </button>
  )
}
