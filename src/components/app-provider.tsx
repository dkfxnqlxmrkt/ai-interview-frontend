import { useCallback, useMemo, useState } from 'react'
import { AppContext, type AppNotification, type User } from '@/components/app-context'

const DEMO_USER: User = {
  name: '김지원',
  email: 'jiwon.kim@gmail.com',
  provider: 'GOOGLE',
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(DEMO_USER)
  const [notifications, setNotifications] = useState<AppNotification[]>([])

  const login = useCallback((provider: User['provider']) => {
    setUser({ ...DEMO_USER, provider })
  }, [])

  const logout = useCallback(() => setUser(null), [])

  const pushReportNotification = useCallback(() => {
    const notification: AppNotification = {
      id: crypto.randomUUID(),
      title: '면접 리포트가 완성되었습니다',
      description: '백엔드 개발자 · 신입 모의 면접의 코칭 리포트를 확인해 보세요.',
      href: '/report?status=COMPLETED',
      createdAt: new Date(),
      read: false,
    }
    setNotifications((prev) => [notification, ...prev])
    return notification
  }, [])

  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
  }, [])

  const value = useMemo(
    () => ({
      user,
      login,
      logout,
      notifications,
      unreadCount: notifications.filter((n) => !n.read).length,
      pushReportNotification,
      markAllRead,
    }),
    [user, login, logout, notifications, pushReportNotification, markAllRead],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
