import { Navigate, useParams, useSearchParams } from 'react-router'
import { ReportView } from '@/components/report/report-view'
import type { InterviewStatus } from '@/lib/mock-data'
import { parseSessionId } from '@/lib/session-id'

type ReportStatus = Exclude<InterviewStatus, 'IN_PROGRESS'>
const STATUSES: ReportStatus[] = ['ANALYZING', 'COMPLETED', 'FAILED']

export function ReportPage() {
  const params = useParams()
  const sessionId = parseSessionId(params.sessionId)
  const [searchParams] = useSearchParams()

  if (sessionId === null) return <Navigate to="/history" replace />

  // v0 데모: ?status= 쿼리로 상태 화면을 고른다. 세션 상세·리포트 조회 연동은 AIS-26에서 한다.
  const status = searchParams.get('status')
  const initial = STATUSES.includes(status as ReportStatus) ? (status as ReportStatus) : 'COMPLETED'
  return (
    <>
      <title>면접 결과 리포트 | ai-interview</title>
      <ReportView key={`${sessionId}-${initial}`} sessionId={sessionId} initialStatus={initial} />
    </>
  )
}
