// Core API 직접 호출 (테스트 계정 준비용). 화면 흐름은 page로 검증하고, 여기서는 준비 단계만 한다.
import { randomBytes, randomUUID } from 'node:crypto'
import type { APIRequestContext } from '@playwright/test'

export const API_BASE_URL = process.env.E2E_API_BASE_URL ?? 'http://localhost:8080'

/** 앱 token-store의 Refresh Token 저장 키 (src/auth/token-store.ts REFRESH_TOKEN_KEY) */
export const REFRESH_TOKEN_KEY = 'ai-interview.refreshToken'

export type TestAccount = {
  loginId: string
  /** 실행마다 랜덤 생성. 파일·로그에 남기지 않는다 */
  password: string
  name: string
  email: string
}

export type Tokens = {
  accessToken: string
  refreshToken: string
}

/** 실행마다 새 계정 (UUID 기반 loginId: 영문·숫자·_ 4~50자) */
export function newTestAccount(): TestAccount {
  const loginId = `e2e_${randomUUID().replaceAll('-', '').slice(0, 24)}`
  return {
    loginId,
    password: randomBytes(24).toString('base64url'),
    name: 'E2E 테스트',
    email: `${loginId}@example.com`,
  }
}

export async function signup(request: APIRequestContext, account: TestAccount): Promise<void> {
  const response = await request.post(`${API_BASE_URL}/api/v1/auth/signup`, {
    data: { loginId: account.loginId, password: account.password, name: account.name, email: account.email },
  })
  if (response.status() !== 201 && response.status() !== 200) {
    throw new Error(`회원가입 실패: ${response.status()} ${await response.text()}`)
  }
}

export async function login(request: APIRequestContext, account: TestAccount): Promise<Tokens> {
  const response = await request.post(`${API_BASE_URL}/api/v1/auth/login`, {
    data: { loginId: account.loginId, password: account.password },
  })
  if (!response.ok()) throw new Error(`로그인 실패: ${response.status()}`)
  const body = (await response.json()) as Tokens
  return { accessToken: body.accessToken, refreshToken: body.refreshToken }
}

export type SessionStatus = 'IN_PROGRESS' | 'ANALYZING' | 'COMPLETED' | 'FAILED' | 'NO_ANSWER' | 'ABANDONED'
export type AnalysisStatus = 'PENDING' | 'ANALYZING' | 'COMPLETED' | 'FAILED' | 'SKIPPED'

/** GET /api/v1/interviews/sessions/{sessionId} (backend SessionDetailResponse). 검사에 쓰는 필드만 둔다 */
export type SessionDetail = {
  sessionId: number
  status: SessionStatus
  qaLogs: {
    qaLogId: number
    step: number
    questionType: 'MAIN' | 'FOLLOW_UP'
    answerText: string | null
    analysisStatus: AnalysisStatus
  }[]
}

export async function getSessionDetail(
  request: APIRequestContext,
  accessToken: string,
  sessionId: number,
): Promise<SessionDetail> {
  const response = await request.get(`${API_BASE_URL}/api/v1/interviews/sessions/${sessionId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok()) throw new Error(`세션 조회 실패: ${response.status()}`)
  return (await response.json()) as SessionDetail
}
