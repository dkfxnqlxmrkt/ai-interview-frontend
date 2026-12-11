import { useCallback, useMemo, useState } from 'react'
import { AppContext, type AppNotification } from '@/components/app-context'

/** 알림 상태(읽지 않음 배지는 클라이언트 상태로만 관리). v0 데모, AIS-26에서 SSE 연동으로 교체 */
export function AppProvider({ children }: { children: React.ReactNode }) {
  const [notifications, setNotifications] = useState<AppNotification[]>([])

  const pushReportNotification = useCallback(() => {
    const notification: AppNotification = {
      id: crypto.randomUUID(),
      title: '면접 리포트가 완성되었습니다',
      description: '백엔드 개발자 · 신입 모의 면접의 코칭 리포트를 확인해 보세요.',
      // 데모 세션 id. 리포트 화면이 v0이라 status 쿼리를 함께 넘긴다
      href: '/report/1024?status=COMPLETED',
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
      notifications,
      unreadCount: notifications.filter((n) => !n.read).length,
      pushReportNotification,
      markAllRead,
    }),
    [notifications, pushReportNotification, markAllRead],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
