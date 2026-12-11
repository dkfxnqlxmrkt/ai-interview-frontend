import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { subscribeNotifications, type NotificationEvent } from '@/api/notifications'
import { useAuth } from '@/auth/auth-context'
import { useLatest } from '@/hooks/use-latest'
import { formatScore } from '@/lib/score'
import {
  NotificationContext,
  type AppNotification,
  type ConnectionState,
  type NotificationListener,
  type NotificationSignal,
} from '@/notifications/notification-context'

/** 벨 메뉴에 남기는 최대 개수 */
const MAX_NOTIFICATIONS = 20

/**
 * 전역 SSE 알림 (5-1 문서 2장, 3-2 문서 2-3).
 * 로그인한 동안 공통 레이아웃에서 한 번 구독하고, 로그아웃·사용자 변경·언마운트 때 연결을 닫는다.
 * REPORT_READY·REPORT_FAILED를 받으면 토스트와 벨 배지로 알리고, 구독 중인 화면(리포트)에 신호를 전달한다.
 */
export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { status, user } = useAuth()
  const userId = status === 'authenticated' ? (user?.userId ?? null) : null
  const navigate = useNavigate()
  const navigateRef = useLatest(navigate)

  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [connection, setConnection] = useState<ConnectionState>('idle')
  const listeners = useRef(new Set<NotificationListener>())

  const emit = useCallback((signal: NotificationSignal) => {
    for (const listener of [...listeners.current]) listener(signal)
  }, [])

  useEffect(() => {
    if (userId === null) return
    const seen = new Set<string>()

    const unsubscribe = subscribeNotifications({
      onStateChange: setConnection,
      onConnected: ({ reconnected }) => emit({ type: 'CONNECTED', reconnected }),
      onEvent: (event) => {
        // 여러 연결·재연결로 같은 이벤트가 다시 오면 한 번만 알린다 (SSE id 기준)
        if (event.id !== null) {
          if (seen.has(event.id)) return
          seen.add(event.id)
        }
        const notification = toNotification(event)
        setNotifications((prev) => [notification, ...prev].slice(0, MAX_NOTIFICATIONS))
        showToast(notification, (href) => navigateRef.current(href))
        emit(event)
      },
    })

    return () => {
      unsubscribe()
      setConnection('idle')
      setNotifications([])
    }
  }, [userId, emit, navigateRef])

  const markAllRead = useCallback(() => {
    setNotifications((prev) => (prev.some((n) => !n.read) ? prev.map((n) => ({ ...n, read: true })) : prev))
  }, [])

  const subscribe = useCallback((listener: NotificationListener) => {
    listeners.current.add(listener)
    return () => {
      listeners.current.delete(listener)
    }
  }, [])

  const value = useMemo(
    () => ({
      notifications,
      unreadCount: notifications.filter((n) => !n.read).length,
      markAllRead,
      connection,
      subscribe,
    }),
    [notifications, markAllRead, connection, subscribe],
  )

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
}

function toNotification(event: NotificationEvent): AppNotification {
  const { sessionId } = event.data
  const base = {
    id: event.id ?? crypto.randomUUID(),
    kind: event.type,
    sessionId,
    href: `/report/${sessionId}`,
    createdAt: new Date(),
    read: false,
  }
  if (event.type === 'REPORT_READY') {
    return {
      ...base,
      title: '면접 리포트가 완성되었습니다',
      description: `종합 점수 ${formatScore(event.data.totalScore)}점. AI 코칭 리포트를 확인해 보세요.`,
    }
  }
  return {
    ...base,
    title: '리포트 생성에 실패했습니다',
    description: '리포트 화면에서 다시 분석을 요청할 수 있어요.',
  }
}

function showToast(notification: AppNotification, go: (href: string) => void) {
  const options = {
    description: notification.description,
    duration: 8000,
    action: { label: '보러가기', onClick: () => go(notification.href) },
  }
  if (notification.kind === 'REPORT_READY') toast.success(notification.title, options)
  else toast.error(notification.title, options)
}
