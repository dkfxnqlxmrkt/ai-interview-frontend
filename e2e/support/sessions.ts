// 면접 세션 준비를 Core API로 직접 한다 (fake 모드). 이력·리포트·알림 시나리오의 데이터 준비용이며, 면접 화면 흐름은
// 시나리오 2(support/interview.ts)가 검사한다. 앱 코드나 페이지 크기는 건드리지 않는다.
import { expect, type APIRequestContext } from '@playwright/test'
import { API_BASE_URL } from './api'
import type { CreatedSession, Question } from './interview'

const SESSIONS_URL = `${API_BASE_URL}/api/v1/interviews/sessions`

const ANSWER_TEXT = '문제를 정의하고 로그와 지표로 원인을 찾은 뒤 팀과 함께 해결책을 검증했습니다'

function auth(accessToken: string) {
  return { Authorization: `Bearer ${accessToken}` }
}

/** POST /sessions (201). 첫 질문 생성까지 동기로 끝난다 */
export async function createSessionApi(
  request: APIRequestContext,
  accessToken: string,
  { occupation = 'ICT', experience = 'NEW' }: { occupation?: string; experience?: string } = {},
): Promise<CreatedSession> {
  const response = await request.post(SESSIONS_URL, {
    headers: auth(accessToken),
    data: { occupation, experience },
  })
  expect(response.status(), '세션 생성은 201').toBe(201)
  return (await response.json()) as CreatedSession
}

/** 모든 문항에 답한다: 문항마다 답변 202 → 다음 질문 200. 마지막 답변 뒤에는 finish를 부르지 않는다 */
export async function answerAllApi(
  request: APIRequestContext,
  accessToken: string,
  session: CreatedSession,
): Promise<void> {
  let question: Question = session.question
  for (let step = 1; step <= session.maxQuestions; step++) {
    const answered = await request.post(`${SESSIONS_URL}/${session.sessionId}/answers`, {
      headers: auth(accessToken),
      data: { qaLogId: question.qaLogId, answerText: ANSWER_TEXT, answerTimeSec: 10 },
    })
    expect(answered.status(), `Q${step} 답변 제출은 202`).toBe(202)
    if (step === session.maxQuestions) break
    const next = await request.post(`${SESSIONS_URL}/${session.sessionId}/questions/next`, {
      headers: auth(accessToken),
    })
    expect(next.status(), `Q${step + 1} 출제는 200`).toBe(200)
    question = (await next.json()) as Question
  }
}

/** POST /sessions/{id}/finish (202, ANALYZING) */
export async function finishApi(request: APIRequestContext, accessToken: string, sessionId: number): Promise<void> {
  const response = await request.post(`${SESSIONS_URL}/${sessionId}/finish`, { headers: auth(accessToken) })
  expect(response.status(), 'finish는 202').toBe(202)
}

/** 면접 한 번을 API로 끝까지 진행한다: 생성 → 모든 문항 답변 → finish. 리포트 결과는 기다리지 않는다 */
export async function runInterviewApi(request: APIRequestContext, accessToken: string): Promise<CreatedSession> {
  const session = await createSessionApi(request, accessToken)
  await answerAllApi(request, accessToken, session)
  await finishApi(request, accessToken, session.sessionId)
  return session
}

export type SessionSummary = {
  sessionId: number
  status: string
  totalScore: number | null
}

/** GET /sessions?page&size (내 면접 이력) */
export async function listSessionsApi(
  request: APIRequestContext,
  accessToken: string,
  { page = 0, size = 100 }: { page?: number; size?: number } = {},
): Promise<{ content: SessionSummary[]; totalElements: number }> {
  const response = await request.get(`${SESSIONS_URL}?page=${page}&size=${size}`, { headers: auth(accessToken) })
  expect(response.ok(), '이력 조회').toBe(true)
  return (await response.json()) as { content: SessionSummary[]; totalElements: number }
}
