// 계정·면접 API 직접 호출 (테스트 계정 준비용). 화면 흐름은 page로 검증하고, 여기서는 준비 단계만 한다.
import { randomBytes, randomUUID } from 'node:crypto'
import type { APIRequestContext, APIResponse } from '@playwright/test'
import { readVerificationCode } from './mailpit'

/** 계정·면접 API를 경로로 나눠 주는 주소. 기본은 화면 출처(dev 프록시·compose nginx), k3d는 Ingress */
export const API_BASE_URL = process.env.E2E_API_BASE_URL ?? 'http://localhost:5173'

/** 계정 서비스가 Refresh Token을 담는 HttpOnly 쿠키 이름 (3-2 문서 1-1 "쿠키") */
export const REFRESH_COOKIE_NAME = 'ais_refresh_token'

/** 앱 주소(baseURL)의 브라우저 쿠키로 넣을 Refresh Token. 만료를 주지 않으면 세션 쿠키다 */
export function refreshCookie(value: string, baseURL: string | undefined) {
  if (!baseURL) throw new Error('baseURL이 없다 (playwright.config.ts use.baseURL)')
  return {
    name: REFRESH_COOKIE_NAME,
    value,
    domain: new URL(baseURL).hostname,
    path: '/api/v1/auth',
    httpOnly: true,
    sameSite: 'Strict' as const,
  }
}

export type TestAccount = {
  loginId: string
  /** 실행마다 랜덤 생성. 파일·로그에 남기지 않는다 */
  password: string
  name: string
  email: string
}

export type Tokens = {
  accessToken: string
  /** 응답 쿠키 ais_refresh_token 값 (본문에는 없다) */
  refreshToken: string
}

/** 이 테스트에서 만든 계정. 끝나면 withdrawCreatedAccounts가 비운다 */
const createdAccounts: TestAccount[] = []

/** 실행마다 새 계정 (UUID 기반 loginId: 영문·숫자·_ 4~50자). 이메일도 계정마다 달라 재요청 60초 제한에 걸리지 않는다 */
export function newTestAccount(): TestAccount {
  const loginId = `e2e_${randomUUID().replaceAll('-', '').slice(0, 24)}`
  const account = {
    loginId,
    password: randomBytes(24).toString('base64url'),
    name: 'E2E 테스트',
    email: `${loginId}@example.com`,
  }
  createdAccounts.push(account)
  return account
}

/**
 * newTestAccount로 만든 계정을 모두 탈퇴시킨다 (3-2 문서 1-9). 테스트가 비밀번호를 바꿨으면 account.password도 바꿔 둬야 한다.
 * 실패해도 테스트 결과를 덮지 않게 경고만 남긴다.
 */
export async function withdrawCreatedAccounts(request: APIRequestContext): Promise<void> {
  for (const account of createdAccounts.splice(0)) {
    try {
      const { accessToken } = await login(request, account)
      await expectNoContent(
        '탈퇴',
        await request.post(`${API_BASE_URL}/api/v1/users/me/withdrawal`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          data: { currentPassword: account.password },
        }),
      )
    } catch (error) {
      // Playwright 오류의 호출 로그에는 요청 헤더(토큰)가 나오므로 첫 줄만 남긴다
      const reason = String(error).split('\n')[0]
      console.warn(`[e2e] 경고: 테스트 계정 ${account.loginId}을 지우지 못했다. ${reason}`)
    }
  }
}

/** 가입 절차 그대로(3-2 문서 1-6): 코드 요청 → Mailpit에서 코드 읽기 → 확인 → 가입 */
export async function signup(request: APIRequestContext, account: TestAccount): Promise<void> {
  await expectNoContent(
    'API 인증 코드 요청',
    await request.post(`${API_BASE_URL}/api/v1/auth/email-verifications`, { data: { email: account.email } }),
  )
  const code = await readVerificationCode(request, account.email)
  await expectNoContent(
    'API 인증 코드 확인',
    await request.post(`${API_BASE_URL}/api/v1/auth/email-verifications/confirm`, {
      data: { email: account.email, code },
    }),
  )
  const response = await request.post(`${API_BASE_URL}/api/v1/auth/signup`, {
    data: { loginId: account.loginId, password: account.password, name: account.name, email: account.email },
  })
  if (response.status() !== 201 && response.status() !== 200) {
    throw new Error(`회원가입 실패: ${response.status()} ${await response.text()}`)
  }
}

async function expectNoContent(label: string, response: APIResponse): Promise<void> {
  if (response.status() !== 204) throw new Error(`${label} 실패: ${response.status()} ${await response.text()}`)
}

export async function login(request: APIRequestContext, account: TestAccount): Promise<Tokens> {
  const response = await request.post(`${API_BASE_URL}/api/v1/auth/login`, {
    data: { loginId: account.loginId, password: account.password },
  })
  if (!response.ok()) throw new Error(`로그인 실패: ${response.status()}`)
  const body = (await response.json()) as { accessToken: string }
  const cookie = response
    .headersArray()
    .find((h) => h.name.toLowerCase() === 'set-cookie' && h.value.startsWith(`${REFRESH_COOKIE_NAME}=`))
  const refreshToken = cookie?.value.split(';')[0].slice(REFRESH_COOKIE_NAME.length + 1)
  if (!refreshToken) throw new Error('로그인 응답에 Refresh Token 쿠키가 없다')
  return { accessToken: body.accessToken, refreshToken }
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
