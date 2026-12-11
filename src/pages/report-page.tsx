import { Navigate, useParams } from 'react-router'
import { ReportView } from '@/components/report/report-view'
import { parseSessionId } from '@/lib/session-id'

export function ReportPage() {
  const params = useParams()
  const sessionId = parseSessionId(params.sessionId)

  if (sessionId === null) return <Navigate to="/history" replace />

  // 화면 상태는 세션 상세·리포트 조회(서버 응답)로 정한다. 주소 쿼리(?status=)는 보지 않는다.
  return (
    <>
      <title>면접 결과 리포트 | ai-interview</title>
      <ReportView key={sessionId} sessionId={sessionId} />
    </>
  )
}
