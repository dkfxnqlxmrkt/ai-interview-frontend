import { Navigate, type RouteObject } from 'react-router'
import { HistoryPage } from '@/pages/history-page'
import { InterviewPage } from '@/pages/interview-page'
import { LoginPage } from '@/pages/login-page'
import { ReportPage } from '@/pages/report-page'
import { SetupPage } from '@/pages/setup-page'
import { RootLayout } from '@/root-layout'

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      { index: true, element: <Navigate to="/login" replace /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'setup', element: <SetupPage /> },
      { path: 'interview', element: <InterviewPage /> },
      { path: 'report', element: <ReportPage /> },
      { path: 'history', element: <HistoryPage /> },
      { path: '*', element: <Navigate to="/login" replace /> },
    ],
  },
]
