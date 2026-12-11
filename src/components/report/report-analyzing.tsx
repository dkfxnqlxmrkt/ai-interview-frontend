import { Link } from 'react-router'
import { BellRing, Loader2, RefreshCw, WifiOff } from 'lucide-react'
import { errorMessage } from '@/api/errors'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { ConnectionState } from '@/notifications/notification-context'

const CONNECTION_TEXT: Record<ConnectionState, string> = {
  open: '실시간 알림이 연결되어 있어요. 리포트가 완성되면 이 화면이 바로 바뀝니다.',
  connecting: '실시간 알림에 연결하는 중입니다...',
  reconnecting: '실시간 알림 연결이 끊겨 다시 연결하는 중입니다. 상태 새로고침으로 직접 확인할 수 있어요.',
  idle: '실시간 알림이 연결되어 있지 않습니다. 상태 새로고침으로 직접 확인해 주세요.',
}

export function ReportAnalyzing({
  connection,
  refreshing,
  refreshError,
  onRefresh,
}: {
  connection: ConnectionState
  refreshing: boolean
  refreshError: unknown
  onRefresh: () => void
}) {
  const connected = connection === 'open'
  return (
    <section className="flex flex-col items-center gap-8 rounded-2xl border bg-card px-6 py-12 text-center md:py-16">
      <div className="relative flex size-20 items-center justify-center">
        <span className="absolute inset-0 animate-ping rounded-full bg-primary/10" aria-hidden="true" />
        <span className="relative flex size-16 items-center justify-center rounded-full bg-secondary">
          <Loader2 className="size-8 animate-spin text-primary" aria-hidden="true" />
        </span>
      </div>

      <div className="flex max-w-md flex-col gap-2" role="status">
        <h1 className="text-2xl font-bold tracking-tight text-balance">AI가 답변을 분석하고 있습니다</h1>
        <p className="leading-relaxed text-pretty text-muted-foreground">
          분석에는 보통 1~3분 정도 걸립니다. 페이지를 떠나도 괜찮아요. 리포트가 완성되면 실시간 알림으로 알려드릴게요.
        </p>
      </div>

      <p
        className={cn(
          'flex max-w-md items-center gap-1.5 text-xs',
          connected ? 'text-muted-foreground' : 'text-destructive',
        )}
        data-testid="sse-connection"
        data-state={connection}
      >
        {connected ? (
          <BellRing className="size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <WifiOff className="size-3.5 shrink-0" aria-hidden="true" />
        )}
        {CONNECTION_TEXT[connection]}
      </p>

      {refreshError !== null && (
        <p className="text-sm text-destructive" role="alert">
          상태를 확인하지 못했습니다. {errorMessage(refreshError)}
        </p>
      )}

      <div className="flex flex-col items-center gap-3 sm:flex-row">
        <Button variant="outline" size="lg" className="h-10 px-4" onClick={onRefresh} disabled={refreshing}>
          <RefreshCw className={cn(refreshing && 'animate-spin')} aria-hidden="true" />
          상태 새로고침
        </Button>
        <Link to="/history" className={buttonVariants({ variant: 'outline', size: 'lg', className: 'h-10 px-4' })}>
          내 면접 이력으로 이동
        </Link>
      </div>
    </section>
  )
}
