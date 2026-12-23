import { Navigate, type RouteObject } from 'react-router'
import { FullPageLoading, RequireAuth } from '@/components/require-auth'
import { LoginPage } from '@/pages/login-page'
import { OAuthCallbackPage } from '@/pages/oauth-callback-page'
import { RootLayout } from '@/root-layout'

/**
 * 라우트 표.
 * 첫 화면인 로그인·OAuth 콜백과 공통 레이아웃·인증 가드는 앱 묶음에 두고,
 * 로그인 뒤 화면(대기실·면접·리포트·이력·계정 설정)은 lazy로 나눠 해당 경로에 처음 갈 때 받는다.
 */
export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      { index: true, element: <Navigate to="/login" replace /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'oauth2/callback', element: <OAuthCallbackPage /> },
      {
        element: <RequireAuth />,
        // 첫 진입 경로가 lazy 화면이면 모듈을 받는 동안 보여준다. 공통 레이아웃(헤더·인증 복구)은 그동안 먼저 렌더링된다
        hydrateFallbackElement: <FullPageLoading label="화면을 불러오는 중..." />,
        children: [
          {
            path: 'setup',
            lazy: async () => ({ Component: (await import('@/pages/setup-page')).SetupPage }),
          },
          {
            path: 'interview/:sessionId',
            lazy: async () => ({ Component: (await import('@/pages/interview-page')).InterviewPage }),
          },
          {
            path: 'report/:sessionId',
            lazy: async () => ({ Component: (await import('@/pages/report-page')).ReportPage }),
          },
          {
            path: 'history',
            lazy: async () => ({ Component: (await import('@/pages/history-page')).HistoryPage }),
          },
          {
            path: 'account',
            lazy: async () => ({ Component: (await import('@/pages/account-page')).AccountPage }),
          },
        ],
      },
      { path: '*', element: <Navigate to="/login" replace /> },
    ],
  },
]
