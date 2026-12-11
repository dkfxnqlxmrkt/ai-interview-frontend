import { Link, useLocation, useNavigate } from 'react-router'
import { Bell, History, LogOut, PlayCircle, UserRound } from 'lucide-react'
import { useAuth } from '@/auth/auth-context'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { useNotifications } from '@/notifications/notification-context'

const NAV_ITEMS = [
  { href: '/setup', label: '새 면접 시작', icon: PlayCircle },
  { href: '/history', label: '내 면접 이력', icon: History },
]

export function SiteHeader() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { status, user, logout } = useAuth()
  const { notifications, unreadCount, markAllRead } = useNotifications()
  // 로그인 전(로그인·OAuth 콜백 화면, 상태 확인 중)에는 메뉴·알림·프로필을 숨긴다
  const signedInUser = status === 'authenticated' ? user : null
  const onAuthPage = pathname === '/login' || pathname.startsWith('/oauth2')

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 md:gap-6">
        <Link to={signedInUser ? '/setup' : '/login'} className="flex items-center gap-2 font-bold tracking-tight">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary font-mono text-sm text-primary-foreground">
            ai
          </span>
          <span className="hidden sm:inline">ai-interview</span>
        </Link>

        {signedInUser && (
          <nav aria-label="주요 메뉴" className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active = pathname.startsWith(item.href)
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors',
                    active ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <item.icon className="size-4" aria-hidden="true" />
                  <span className="hidden md:inline">{item.label}</span>
                  <span className="md:hidden">{item.href === '/setup' ? '시작' : '이력'}</span>
                </Link>
              )
            })}
          </nav>
        )}

        <div className="ml-auto flex items-center gap-1">
          {signedInUser ? (
            <>
              <DropdownMenu onOpenChange={(open) => !open && markAllRead()}>
                <DropdownMenuTrigger
                  className={cn(buttonVariants({ variant: 'ghost', size: 'icon-lg' }), 'relative')}
                  aria-label={unreadCount > 0 ? `알림 ${unreadCount}개 읽지 않음` : '알림'}
                >
                  <Bell className="size-5" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 font-mono text-[10px] leading-4 text-primary-foreground">
                      {unreadCount}
                    </span>
                  )}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-80">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>알림</DropdownMenuLabel>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  {notifications.length === 0 ? (
                    <p className="px-3 py-6 text-center text-sm text-muted-foreground">새로운 알림이 없습니다.</p>
                  ) : (
                    notifications.slice(0, 5).map((n) => (
                      <DropdownMenuItem
                        key={n.id}
                        onClick={() => navigate(n.href)}
                        className="flex flex-col items-start gap-0.5 py-2"
                      >
                        <span className="flex items-center gap-2 text-sm font-medium">
                          {!n.read && <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />}
                          {n.title}
                        </span>
                        <span className="text-xs text-muted-foreground">{n.description}</span>
                      </DropdownMenuItem>
                    ))
                  )}
                </DropdownMenuContent>
              </DropdownMenu>

              <DropdownMenu>
                <DropdownMenuTrigger
                  className="flex items-center gap-2 rounded-full p-1 pr-2 transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                  aria-label="사용자 메뉴"
                >
                  <Avatar className="size-8">
                    <AvatarFallback className="bg-secondary text-xs font-medium text-secondary-foreground">
                      {signedInUser.name.slice(-2)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden text-sm font-medium lg:inline">{signedInUser.name}</span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="flex flex-col gap-0.5">
                      <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                        <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
                        로그인됨 · {signedInUser.name}
                      </span>
                      <span className="text-xs font-normal">{signedInUser.email}</span>
                    </DropdownMenuLabel>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate('/history')}>
                    <UserRound aria-hidden="true" />
                    마이페이지
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onClick={() => void handleLogout()}>
                    <LogOut aria-hidden="true" />
                    로그아웃
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            status === 'unauthenticated' &&
            !onAuthPage && (
              <Link to="/login" className={buttonVariants({ size: 'lg' })}>
                로그인
              </Link>
            )
          )}
        </div>
      </div>
    </header>
  )
}
