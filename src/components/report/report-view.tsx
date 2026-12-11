import { useState } from 'react'
import { useNavigate } from 'react-router'
import { SegmentedControl, TestControlBar } from '@/components/test-controls'
import { ReportAnalyzing } from '@/components/report/report-analyzing'
import { ReportCompleted } from '@/components/report/report-completed'
import { ReportFailed } from '@/components/report/report-failed'

type ReportStatus = 'ANALYZING' | 'COMPLETED' | 'FAILED'

export function ReportView({ sessionId, initialStatus }: { sessionId: number; initialStatus: ReportStatus }) {
  const navigate = useNavigate()
  const [status, setStatus] = useState<ReportStatus>(initialStatus)

  function changeStatus(next: ReportStatus) {
    setStatus(next)
    navigate(`/report/${sessionId}?status=${next}`, { replace: true })
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
      <TestControlBar>
        <SegmentedControl
          label="리포트 상태"
          value={status}
          onChange={changeStatus}
          options={[
            { value: 'ANALYZING', label: 'ANALYZING' },
            { value: 'COMPLETED', label: 'COMPLETED' },
            { value: 'FAILED', label: 'FAILED' },
          ]}
        />
      </TestControlBar>

      {status === 'ANALYZING' && <ReportAnalyzing />}
      {status === 'FAILED' && <ReportFailed onRetry={() => changeStatus('ANALYZING')} />}
      {status === 'COMPLETED' && <ReportCompleted />}
    </div>
  )
}
