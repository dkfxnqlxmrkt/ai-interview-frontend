import { Outlet } from 'react-router'
import { SiteHeader } from '@/components/site-header'
import { Toaster } from '@/components/ui/sonner'
import { AuthProvider } from '@/auth/auth-provider'
import { NotificationProvider } from '@/notifications/notification-provider'

export function RootLayout() {
  return (
    <AuthProvider>
      <NotificationProvider>
        <SiteHeader />
        <main className="min-h-[calc(100dvh-4rem)]">
          <Outlet />
        </main>
        <Toaster position="bottom-right" />
      </NotificationProvider>
    </AuthProvider>
  )
}
