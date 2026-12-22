// 인증 API (3-2 문서 1장). 토큰 저장은 이 모듈과 client.ts에서만 한다.

import { apiFetch, apiUrl, refreshSession } from '@/api/client'
import type {
  EmailVerificationConfirmRequest,
  EmailVerificationRequest,
  LoginIdRecoveryResponse,
  LoginRequest,
  OAuthLinkRequest,
  PasswordResetCompleteRequest,
  PasswordResetRequest,
  SignupRequest,
  SignupResponse,
  TokenResponse,
} from '@/api/types'
import { clearTokens, getRefreshToken, setTokens } from '@/auth/token-store'

/**
 * 가입 인증 코드(6자리)를 메일로 보낸다 (204, 3-2 문서 1-6). 다시 요청하면 이전 코드는 쓸 수 없다.
 * 실패: INVALID_INPUT(400), DUPLICATE_EMAIL(409), EMAIL_VERIFICATION_TOO_FREQUENT(429, 60초), EMAIL_SEND_FAILED(503)
 */
export function requestEmailVerification(request: EmailVerificationRequest): Promise<void> {
  return apiFetch<void>('/api/v1/auth/email-verifications', { method: 'POST', body: request, auth: false })
}

/**
 * 가입 인증 코드 확인 (204). 성공하면 30분 안에 같은 이메일로 가입할 수 있다.
 * 실패: INVALID_INPUT·INVALID_VERIFICATION_CODE·VERIFICATION_CODE_EXPIRED(400), VERIFICATION_ATTEMPTS_EXCEEDED(429)
 */
export function confirmEmailVerification(request: EmailVerificationConfirmRequest): Promise<void> {
  return apiFetch<void>('/api/v1/auth/email-verifications/confirm', { method: 'POST', body: request, auth: false })
}

/**
 * 아이디 찾기 코드 요청 (204, 3-2 문서 1-8). 가입 여부와 관계없이 같은 응답이고, 메일은 응답 뒤 비동기로 간다.
 * 실패: INVALID_INPUT(400), EMAIL_VERIFICATION_TOO_FREQUENT(429, Retry-After)
 */
export function requestLoginIdRecovery(request: EmailVerificationRequest): Promise<void> {
  return apiFetch<void>('/api/v1/auth/login-id-recovery', { method: 'POST', body: request, auth: false })
}

/**
 * 아이디 찾기 코드 확인 (200). 코드는 1회용이다.
 * 실패: INVALID_INPUT·INVALID_VERIFICATION_CODE·VERIFICATION_CODE_EXPIRED(400), VERIFICATION_ATTEMPTS_EXCEEDED(429)
 */
export function confirmLoginIdRecovery(request: EmailVerificationConfirmRequest): Promise<LoginIdRecoveryResponse> {
  return apiFetch<LoginIdRecoveryResponse>('/api/v1/auth/login-id-recovery/confirm', {
    method: 'POST',
    body: request,
    auth: false,
  })
}

/** 비밀번호 재설정 코드 요청 (204). 아이디·이메일이 같은 계정일 때만 메일이 가고 응답은 항상 같다. 실패는 아이디 찾기와 같음 */
export function requestPasswordReset(request: PasswordResetRequest): Promise<void> {
  return apiFetch<void>('/api/v1/auth/password-reset', { method: 'POST', body: request, auth: false })
}

/** 비밀번호 재설정 코드 확인 (204). 실패는 아이디 찾기 확인과 같음 */
export function confirmPasswordReset(request: EmailVerificationConfirmRequest): Promise<void> {
  return apiFetch<void>('/api/v1/auth/password-reset/confirm', { method: 'POST', body: request, auth: false })
}

/**
 * 새 비밀번호 설정 (204). 확인한 코드를 다시 보낸다. 성공하면 모든 기기의 Refresh Token이 폐기되고 잠금이 풀린다.
 * 실패: INVALID_INPUT(400), VERIFICATION_CODE_EXPIRED(400, 확인 안 했거나 확인 후 30분 지남), INVALID_VERIFICATION_CODE(400)
 */
export function completePasswordReset(request: PasswordResetCompleteRequest): Promise<void> {
  return apiFetch<void>('/api/v1/auth/password-reset/complete', { method: 'POST', body: request, auth: false })
}

/** 회원가입. 이메일 인증을 먼저 마쳐야 한다(아니면 400 EMAIL_NOT_VERIFIED). 토큰은 발급되지 않는다 (가입 후 login 필요) */
export function signup(request: SignupRequest): Promise<SignupResponse> {
  return apiFetch<SignupResponse>('/api/v1/auth/signup', { method: 'POST', body: request, auth: false })
}

/** 일반 로그인. 성공하면 토큰을 저장한다. 실패: INVALID_CREDENTIALS(401), ACCOUNT_LOCKED(423), INVALID_INPUT(400) */
export async function login(request: LoginRequest): Promise<TokenResponse> {
  const tokens = await apiFetch<TokenResponse>('/api/v1/auth/login', { method: 'POST', body: request, auth: false })
  setTokens(tokens, request.rememberMe ?? false)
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
export async function exchangeOAuthCode(code: string, rememberMe = false): Promise<TokenResponse> {
  const tokens = await apiFetch<TokenResponse>('/api/v1/auth/oauth2/token', {
    method: 'POST',
    body: { code, rememberMe },
    auth: false,
  })
  setTokens(tokens, rememberMe)
  return tokens
}

/**
 * Google 계정 연결 확인 (3-2 문서 1-7). 기존 계정 비밀번호가 맞으면 연결하고 토큰을 저장한다.
 * 실패: INVALID_OAUTH2_LINK_TOKEN·INVALID_CREDENTIALS(401), ACCOUNT_LOCKED(423), DUPLICATE_EMAIL(409)
 */
export async function linkOAuthAccount(request: OAuthLinkRequest): Promise<TokenResponse> {
  const tokens = await apiFetch<TokenResponse>('/api/v1/auth/oauth2/link', {
    method: 'POST',
    body: request,
    auth: false,
  })
  setTokens(tokens, request.rememberMe ?? false)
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
    // 서버 폐기 실패는 무시 (Refresh Token은 미사용 2시간~1일 뒤 만료)
  } finally {
    clearTokens('logout')
  }
}

/** Google 로그인 시작 주소. window.location.assign으로 이동한다 (XHR 아님) */
export function googleLoginUrl(): string {
  return apiUrl('/oauth2/authorization/google')
}
