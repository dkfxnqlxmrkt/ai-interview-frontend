import { createContext, useContext, useEffect } from 'react'
import type { NotificationConnectionState, NotificationEvent } from '@/api/notifications'
import { useLatest } from '@/hooks/use-latest'

/** 벨 메뉴에 쌓이는 알림. 읽지 않음은 클라이언트 상태로만 관리한다 (서버에 저장하지 않음) */
export type AppNotification = {
  /** SSE id가 있으면 그 값 (중복 표시 방지) */
  id: string
  kind: NotificationEvent['type']
  sessionId: number
  title: string
  description: string
  href: string
  createdAt: Date
  read: boolean
}

/** 로그인 전·로그아웃 뒤에는 idle */
export type ConnectionState = NotificationConnectionState | 'idle'

/** 화면이 구독하는 신호: SSE 알림 이벤트, 또는 (재)연결 — 연결 사이 놓친 이벤트를 상태 재조회로 보완할 때 쓴다 */
export type NotificationSignal = NotificationEvent | { type: 'CONNECTED'; reconnected: boolean }

export type NotificationListener = (signal: NotificationSignal) => void

export type NotificationContextValue = {
  notifications: AppNotification[]
  unreadCount: number
  markAllRead: () => void
  connection: ConnectionState
  /** 신호를 구독한다. 반환 함수로 해제한다 */
  subscribe: (listener: NotificationListener) => () => void
}

export const NotificationContext = createContext<NotificationContextValue | null>(null)

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext)
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider')
  return ctx
}

/** 컴포넌트가 마운트된 동안 알림 신호를 받는다. listener는 최신 값을 쓴다 */
export function useNotificationSignal(listener: NotificationListener) {
  const { subscribe } = useNotifications()
  const latest = useLatest(listener)
  useEffect(() => subscribe((signal) => latest.current(signal)), [subscribe, latest])
}
