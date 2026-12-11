import { useMemo } from 'react'
import { Navigate, useParams } from 'react-router'
import { loadSessionHandoff } from '@/api/session-handoff'
import { InterviewView } from '@/components/interview/interview-view'
import { parseSessionId } from '@/lib/session-id'

export function InterviewPage() {
  const params = useParams()
  const sessionId = parseSessionId(params.sessionId)
  // 세션 생성 응답(첫 질문·maxQuestions). 같은 탭에서 대기실을 거쳐 왔을 때만 있다.
  const handoff = useMemo(() => (sessionId === null ? null : loadSessionHandoff(sessionId)), [sessionId])

  if (sessionId === null) return <Navigate to="/setup" replace />

  return (
    <>
      <title>모의 면접 진행 중 | ai-interview</title>
      <InterviewView key={sessionId} sessionId={sessionId} handoff={handoff} />
    </>
  )
}
