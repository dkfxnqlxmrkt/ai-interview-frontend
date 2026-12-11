// MSW 서버와 계약 형식 응답 헬퍼. 모든 테스트가 공유한다 (src/test/setup.ts에서 시작·초기화).
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { API_BASE_URL } from '@/api/client'
import type { CreateSessionResponse, ErrorCode, FieldError, TokenResponse, UserResponse } from '@/api/types'

export const server = setupServer()

export const url = (path: string) => `${API_BASE_URL}${path}`

export function tokenResponse(n = 1): TokenResponse {
  return { accessToken: `access-${n}`, refreshToken: `refresh-${n}`, tokenType: 'Bearer', expiresIn: 1800 }
}

export const meResponse: UserResponse = {
  userId: 1,
  name: '홍길동',
  email: 'user@example.com',
  phoneNumber: '010-1234-5678',
  birthDate: '1998-03-15',
  gender: 'M',
  role: 'ROLE_USER',
  createdAt: '2026-12-01T09:00:00',
}

export const sessionResponse: CreateSessionResponse = {
  sessionId: 42,
  status: 'IN_PROGRESS',
  occupation: 'ICT',
  experience: 'NEW',
  maxQuestions: 5,
  question: { qaLogId: 100, step: 1, questionType: 'MAIN', questionText: '자기소개를 해주세요.' },
}

/** 공통 에러 응답(3-2 1-3) 본문 */
export function errorBody(status: number, code: ErrorCode, message: string, fieldErrors?: FieldError[]) {
  return {
    timestamp: '2026-12-11T09:00:00+09:00',
    status,
    code,
    message,
    path: '/api/v1/test',
    traceId: 'trace-from-server',
    ...(fieldErrors ? { fieldErrors } : {}),
  }
}

export function errorResponse(status: number, code: ErrorCode, message = '에러 메시지', fieldErrors?: FieldError[]) {
  return HttpResponse.json(errorBody(status, code, message, fieldErrors), { status })
}

export { http, HttpResponse }

/** 새로고침 직후 로그인 복구 상태를 만든다: Refresh Token 저장 + refresh·me 응답 */
export function signInAsUser() {
  window.localStorage.setItem('ai-interview.refreshToken', 'refresh-0')
  server.use(
    http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(tokenResponse(1))),
    http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
  )
}
