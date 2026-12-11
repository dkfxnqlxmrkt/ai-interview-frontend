import { apiFetch } from '@/api/client'
import type { CreateSessionRequest, CreateSessionResponse } from '@/api/types'

/**
 * 면접 세션 생성 (201). 첫 질문과 maxQuestions가 함께 온다.
 * 실패: INVALID_INPUT(400), AI_WORKER_UNAVAILABLE(503), AI_WORKER_TIMEOUT(504) — 503/504는 저장되지 않으므로
 * 사용자가 다시 시도하면 된다 (자동 재시도하지 않음).
 */
export function createSession(request: CreateSessionRequest): Promise<CreateSessionResponse> {
  return apiFetch<CreateSessionResponse>('/api/v1/interviews/sessions', { method: 'POST', body: request })
}
