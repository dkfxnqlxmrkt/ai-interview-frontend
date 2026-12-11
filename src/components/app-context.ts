import { createContext, useContext } from 'react'

// 사용자 정보는 useAuth()(src/auth)에서 가져온다. 여기에는 알림 상태만 둔다. (v0 데모, AIS-26에서 SSE 연동으로 교체)

export type AppNotification = {
  id: string
  title: string
  description: string
  href: string
  createdAt: Date
  read: boolean
}

export type AppContextValue = {
  notifications: AppNotification[]
  unreadCount: number
  pushReportNotification: () => AppNotification
  markAllRead: () => void
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
