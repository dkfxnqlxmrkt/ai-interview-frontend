// 인증 API (3-2 문서 1장). 토큰 저장은 이 모듈과 client.ts에서만 한다.

import { apiFetch, OAUTH2_BASE_URL, refreshSession, withAuthLock } from '@/api/client'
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
  WithdrawalRequest,
} from '@/api/types'
import { announceLogin, clearTokens, setLogoutPending, setTokens } from '@/auth/token-store'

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
export function login(request: LoginRequest): Promise<TokenResponse> {
  return issueTokens('/api/v1/auth/login', request)
}

/** 토큰을 받는 요청(로그인·코드 교환·연결 확인)을 갱신과 같은 잠금 안에서 보내고 저장한다 (client.ts withAuthLock) */
function issueTokens(path: string, body: unknown): Promise<TokenResponse> {
  return withAuthLock(async () => {
    const tokens = await apiFetch<TokenResponse>(path, { method: 'POST', body, auth: false })
    setTokens(tokens)
    announceLogin()
    return tokens
  })
}

/**
 * 토큰 재발급 (Rotation). client.ts의 단일 비행 갱신을 그대로 쓴다.
 * Refresh Token 쿠키를 쓰며, 동시 호출은 같은 요청을 기다린다.
 */
export function refresh(): Promise<TokenResponse> {
  return refreshSession()
}

/** Google 로그인 콜백의 일회용 코드(유효 60초, 1회용)를 토큰으로 교환하고 저장한다. 실패: INVALID_AUTHORIZATION_CODE(401) */
export function exchangeOAuthCode(code: string, rememberMe = false): Promise<TokenResponse> {
  return issueTokens('/api/v1/auth/oauth2/token', { code, rememberMe })
}

/**
 * Google 계정 연결 확인 (3-2 문서 1-7). 기존 계정 비밀번호가 맞으면 연결하고 토큰을 저장한다.
 * 실패: INVALID_OAUTH2_LINK_TOKEN·INVALID_CREDENTIALS(401), ACCOUNT_LOCKED(423), DUPLICATE_EMAIL(409)
 */
export function linkOAuthAccount(request: OAuthLinkRequest): Promise<TokenResponse> {
  return issueTokens('/api/v1/auth/oauth2/link', request)
}

/**
 * 로그아웃. 서버가 Refresh Token 쿠키의 토큰을 폐기하고 쿠키를 지운다(204). 실패해도 로컬 토큰은 지우고 다른 탭에 알린다.
 * 서버 요청이 실패하면 HttpOnly 쿠키가 남으므로 표시를 남겨, 다음 시작 때 복구 대신 로그아웃을 다시 한다(AuthProvider).
 * (쿠키가 없거나 이미 폐기된 토큰도 서버는 204)
 */
export async function logout(): Promise<void> {
  try {
    await withAuthLock(() => apiFetch<void>('/api/v1/auth/logout', { method: 'POST', auth: false }))
    setLogoutPending(false)
  } catch {
    setLogoutPending(true)
  } finally {
    clearTokens('logout')
  }
}

/**
 * 회원 탈퇴 (204, 3-2 문서 1-9). 계정과 면접 기록을 바로 모두 지운다. 되돌릴 수 없다.
 * 응답이 Refresh Token 쿠키도 지우므로 logout 요청 없이 토큰만 버리고 다른 탭에 알린다. 서버가 닫은 SSE가 재연결하기 전에 구독이 끝난다.
 * 실패: INVALID_INPUT·INVALID_CURRENT_PASSWORD·EMAIL_MISMATCH(400), ACCOUNT_LOCKED(423), USER_NOT_FOUND(404, 이미 탈퇴)
 */
export async function withdraw(request: WithdrawalRequest): Promise<void> {
  await apiFetch<void>('/api/v1/users/me/withdrawal', { method: 'POST', body: request })
  clearTokens('logout')
}

/** Google 로그인 시작 주소. window.location.assign으로 이동한다 (XHR 아님) */
export function googleLoginUrl(): string {
  return `${OAUTH2_BASE_URL}/oauth2/authorization/google`
}
