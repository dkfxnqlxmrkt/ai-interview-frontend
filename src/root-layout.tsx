import { Outlet } from 'react-router'
import { AppProvider } from '@/components/app-provider'
import { SiteHeader } from '@/components/site-header'
import { SseTestButton } from '@/components/sse-test-button'
import { Toaster } from '@/components/ui/sonner'
import { AuthProvider } from '@/auth/auth-provider'

export function RootLayout() {
  return (
    <AuthProvider>
      <AppProvider>
        <SiteHeader />
        <main className="min-h-[calc(100dvh-4rem)]">
          <Outlet />
        </main>
        <SseTestButton />
        <Toaster position="top-right" />
      </AppProvider>
    </AuthProvider>
  )
}
