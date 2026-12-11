import { Navigate, type RouteObject } from 'react-router'
import { RequireAuth } from '@/components/require-auth'
import { HistoryPage } from '@/pages/history-page'
import { InterviewPage } from '@/pages/interview-page'
import { LoginPage } from '@/pages/login-page'
import { OAuthCallbackPage } from '@/pages/oauth-callback-page'
import { ReportPage } from '@/pages/report-page'
import { SetupPage } from '@/pages/setup-page'
import { RootLayout } from '@/root-layout'

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      { index: true, element: <Navigate to="/login" replace /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'oauth2/callback', element: <OAuthCallbackPage /> },
      {
        element: <RequireAuth />,
        children: [
          { path: 'setup', element: <SetupPage /> },
          { path: 'interview/:sessionId', element: <InterviewPage /> },
          { path: 'report/:sessionId', element: <ReportPage /> },
          { path: 'history', element: <HistoryPage /> },
        ],
      },
      { path: '*', element: <Navigate to="/login" replace /> },
    ],
  },
]
