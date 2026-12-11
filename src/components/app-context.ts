import { createContext, useContext } from 'react'

export type User = {
  name: string
  email: string
  provider: 'GOOGLE' | 'LOCAL'
}

export type AppNotification = {
  id: string
  title: string
  description: string
  href: string
  createdAt: Date
  read: boolean
}

export type AppContextValue = {
  user: User | null
  login: (provider: User['provider']) => void
  logout: () => void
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
