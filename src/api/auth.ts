// 인증 API (3-2 문서 1장). 토큰 저장은 이 모듈과 client.ts에서만 한다.

import { apiFetch, apiUrl, refreshSession } from '@/api/client'
import type { LoginRequest, SignupRequest, SignupResponse, TokenResponse } from '@/api/types'
import { clearTokens, getRefreshToken, setTokens } from '@/auth/token-store'

/** 회원가입. 토큰은 발급되지 않는다 (가입 후 login 필요) */
export function signup(request: SignupRequest): Promise<SignupResponse> {
  return apiFetch<SignupResponse>('/api/v1/auth/signup', { method: 'POST', body: request, auth: false })
}

/** 일반 로그인. 성공하면 토큰을 저장한다. 실패: INVALID_CREDENTIALS(401), ACCOUNT_LOCKED(423), INVALID_INPUT(400) */
export async function login(request: LoginRequest): Promise<TokenResponse> {
  const tokens = await apiFetch<TokenResponse>('/api/v1/auth/login', { method: 'POST', body: request, auth: false })
  setTokens(tokens)
  return tokens
}

/**
 * 토큰 재발급 (Rotation). client.ts의 단일 비행 갱신을 그대로 쓴다.
 * 저장된 Refresh Token을 쓰며, 동시 호출은 같은 요청을 기다린다.
 */
export function refresh(): Promise<TokenResponse> {
  return refreshSession()
}

/** Google 로그인 콜백의 일회용 코드(유효 60초, 1회용)를 토큰으로 교환하고 저장한다. 실패: INVALID_AUTHORIZATION_CODE(401) */
export async function exchangeOAuthCode(code: string): Promise<TokenResponse> {
  const tokens = await apiFetch<TokenResponse>('/api/v1/auth/oauth2/token', {
    method: 'POST',
    body: { code },
    auth: false,
  })
  setTokens(tokens)
  return tokens
}

/**
 * 로그아웃. 서버에 Refresh Token 폐기를 요청하고(204), 실패해도 로컬 토큰은 지운다.
 * 서버 요청 실패는 무시한다 (이미 폐기·없는 토큰도 서버는 204).
 */
export async function logout(refreshToken: string | null = getRefreshToken()): Promise<void> {
  try {
    if (refreshToken !== null) {
      await apiFetch<void>('/api/v1/auth/logout', { method: 'POST', body: { refreshToken }, auth: false })
    }
  } catch {
    // 서버 폐기 실패는 무시 (Refresh Token은 14일 뒤 만료)
  } finally {
    clearTokens('logout')
  }
}

/** Google 로그인 시작 주소. window.location.assign으로 이동한다 (XHR 아님) */
export function googleLoginUrl(): string {
  return apiUrl('/oauth2/authorization/google')
}
