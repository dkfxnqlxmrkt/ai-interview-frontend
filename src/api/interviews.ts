import { apiFetch } from '@/api/client'
import type {
  CreateSessionRequest,
  CreateSessionResponse,
  FinishSessionResponse,
  PageResponse,
  QuestionResponse,
  ReportResponse,
  SessionDetailResponse,
  SessionSummaryResponse,
  SubmitAnswerRequest,
} from '@/api/types'

const SESSIONS_PATH = '/api/v1/interviews/sessions'

/**
 * 면접 세션 생성 (201). 첫 질문과 maxQuestions가 함께 온다.
 * 실패: INVALID_INPUT(400), AI_WORKER_UNAVAILABLE(503), AI_WORKER_TIMEOUT(504) — 503/504는 저장되지 않으므로
 * 사용자가 다시 시도하면 된다 (자동 재시도하지 않음).
 */
export function createSession(request: CreateSessionRequest): Promise<CreateSessionResponse> {
  return apiFetch<CreateSessionResponse>(SESSIONS_PATH, { method: 'POST', body: request })
}

/**
 * 답변 제출 (202, 본문 없음). 채점은 비동기로 진행된다.
 * 실패: QA_LOG_NOT_FOUND(404), ANSWER_ALREADY_SUBMITTED(409, 이미 저장됨 — 중복 제출로 보고 진행),
 * INVALID_SESSION_STATUS(409, 진행 중이 아닌 세션)
 */
export function submitAnswer(sessionId: number, request: SubmitAnswerRequest, signal?: AbortSignal): Promise<void> {
  return apiFetch<void>(`${SESSIONS_PATH}/${sessionId}/answers`, { method: 'POST', body: request, signal })
}

/**
 * 다음 질문 출제 (200). 직전 답변 202를 받은 뒤에 호출한다.
 * 실패: INVALID_SESSION_STATUS·QUESTION_LIMIT_REACHED·PREVIOUS_ANSWER_REQUIRED(409),
 * AI_WORKER_UNAVAILABLE(503)·AI_WORKER_TIMEOUT(504) — 저장되지 않으므로 다시 요청하면 된다.
 */
export function requestNextQuestion(sessionId: number, signal?: AbortSignal): Promise<QuestionResponse> {
  return apiFetch<QuestionResponse>(`${SESSIONS_PATH}/${sessionId}/questions/next`, { method: 'POST', signal })
}

/**
 * 면접 종료·리포트 생성 요청 (202). 마지막 답변 202를 받은 뒤에 호출한다.
 * 내용이 있는 답변이 하나도 없으면 리포트 없이 NO_ANSWER로 끝난다.
 * 실패: INVALID_SESSION_STATUS(409, COMPLETED·NO_ANSWER·ABANDONED 세션)
 */
export function finishSession(sessionId: number, signal?: AbortSignal): Promise<FinishSessionResponse> {
  return apiFetch<FinishSessionResponse>(`${SESSIONS_PATH}/${sessionId}/finish`, { method: 'POST', signal })
}

/** 세션 상세 (200). 면접 화면의 진행 상태 복구와 상태 재조회(409 INVALID_SESSION_STATUS 이후 등)에 쓴다. 다른 사용자 세션은 404 SESSION_NOT_FOUND */
export function getSession(sessionId: number, signal?: AbortSignal): Promise<SessionDetailResponse> {
  return apiFetch<SessionDetailResponse>(`${SESSIONS_PATH}/${sessionId}`, { signal })
}

/** 내 면접 이력 (200, 생성일 내림차순). page는 0부터, size는 1~100 */
export function getSessions(
  params: { page?: number; size?: number } = {},
  signal?: AbortSignal,
): Promise<PageResponse<SessionSummaryResponse>> {
  const query = new URLSearchParams({ page: String(params.page ?? 0), size: String(params.size ?? 20) })
  return apiFetch<PageResponse<SessionSummaryResponse>>(`${SESSIONS_PATH}?${query}`, { signal })
}

/** 종합 코칭 리포트 (200). 아직 생성되지 않았으면 409 REPORT_NOT_READY */
export function getReport(sessionId: number, signal?: AbortSignal): Promise<ReportResponse> {
  return apiFetch<ReportResponse>(`${SESSIONS_PATH}/${sessionId}/report`, { signal })
}
