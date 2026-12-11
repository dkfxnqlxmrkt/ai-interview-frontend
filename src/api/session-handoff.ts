// 세션 생성 응답(201)을 sessionStorage에 sessionId별로 보관한다.
// 세션 상세 API에는 maxQuestions가 없어서, 면접 화면이 새로고침 후에도 첫 질문·maxQuestions를 쓰기 위함이다.
// 같은 탭 안에서만 유지된다 (sessionStorage).

import type { CreateSessionResponse, Question } from '@/api/types'

const KEY_PREFIX = 'ai-interview.session.'

function keyOf(sessionId: number): string {
  return `${KEY_PREFIX}${sessionId}`
}

export function saveSessionHandoff(session: CreateSessionResponse): void {
  try {
    window.sessionStorage.setItem(keyOf(session.sessionId), JSON.stringify(session))
  } catch {
    // 저장소 접근 불가·용량 초과: 새로고침 복구만 안 될 뿐 진행에는 영향 없음
  }
}

/** 저장된 세션 생성 응답. 없거나 형식이 깨졌으면 null */
export function loadSessionHandoff(sessionId: number): CreateSessionResponse | null {
  let raw: string | null
  try {
    raw = window.sessionStorage.getItem(keyOf(sessionId))
  } catch {
    return null
  }
  if (raw === null) return null
  try {
    const parsed = JSON.parse(raw) as unknown
    return isCreateSessionResponse(parsed) && parsed.sessionId === sessionId ? parsed : null
  } catch {
    return null
  }
}

export function clearSessionHandoff(sessionId: number): void {
  try {
    window.sessionStorage.removeItem(keyOf(sessionId))
  } catch {
    // 무시
  }
}

function isCreateSessionResponse(value: unknown): value is CreateSessionResponse {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  const q = v.question as Record<string, unknown> | null | undefined
  return (
    typeof v.sessionId === 'number' &&
    typeof v.maxQuestions === 'number' &&
    typeof v.status === 'string' &&
    typeof q === 'object' &&
    q !== null &&
    typeof q.qaLogId === 'number' &&
    typeof q.questionText === 'string'
  )
}

/**
 * 진행 중인 질문을 handoff에 반영한다. 새로고침하면 마지막으로 받은 질문부터 이어서 진행한다.
 * (그 질문에 이미 답변했으면 제출이 409 ANSWER_ALREADY_SUBMITTED가 되고, 화면은 다음 단계로 넘어간다)
 */
export function updateSessionHandoffQuestion(sessionId: number, question: Question): void {
  const session = loadSessionHandoff(sessionId)
  if (session === null) return
  saveSessionHandoff({ ...session, question })
}
