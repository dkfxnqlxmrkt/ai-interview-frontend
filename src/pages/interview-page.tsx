import { Navigate, useParams } from 'react-router'
import { InterviewLoader } from '@/components/interview/interview-loader'
import { parseSessionId } from '@/lib/session-id'

export function InterviewPage() {
  const params = useParams()
  const sessionId = parseSessionId(params.sessionId)

  if (sessionId === null) return <Navigate to="/setup" replace />

  return (
    <>
      <title>모의 면접 진행 중 | ai-interview</title>
      <InterviewLoader key={sessionId} sessionId={sessionId} />
    </>
  )
}
