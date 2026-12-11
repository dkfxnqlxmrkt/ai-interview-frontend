import { useSearchParams } from 'react-router'
import { ReportView } from '@/components/report/report-view'
import type { InterviewStatus } from '@/lib/mock-data'

type ReportStatus = Exclude<InterviewStatus, 'IN_PROGRESS'>
const STATUSES: ReportStatus[] = ['ANALYZING', 'COMPLETED', 'FAILED']

export function ReportPage() {
  const [searchParams] = useSearchParams()
  const status = searchParams.get('status')
  const initial = STATUSES.includes(status as ReportStatus) ? (status as ReportStatus) : 'COMPLETED'
  return (
    <>
      <title>면접 결과 리포트 | ai-interview</title>
      <ReportView key={initial} initialStatus={initial} />
    </>
  )
}
