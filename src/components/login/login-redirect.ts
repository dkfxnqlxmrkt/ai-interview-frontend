// 로그인 성공 후 이동할 경로와 로그인 실패 안내 문구를 정한다.
// (토큰은 다루지 않는다. Google 로그인 동안 경로와 "로그인 상태 유지" 선택만 sessionStorage에 잠시 보관한다)

import { clientErrorMessage } from '@/api/errors'

/** 로그인 후 기본 이동 경로 */
export const DEFAULT_AFTER_LOGIN = '/setup'

const POST_LOGIN_REDIRECT_KEY = 'ai-interview:post-login-redirect'
const OAUTH_REMEMBER_ME_KEY = 'ai-interview:oauth-remember-me'

type FromLocation = { pathname?: unknown; search?: unknown; hash?: unknown }

/** 로그인·콜백 화면으로 되돌아가지 않도록 막는다 */
function isAuthPath(pathname: string): boolean {
  return pathname === '/login' || pathname.startsWith('/oauth2')
}

/** 같은 앱 안의 경로인지 (외부 주소로 열린 리다이렉트를 막는다) */
function isSafeInternalPath(path: string): boolean {
  return path.startsWith('/') && !path.startsWith('//')
}

/**
 * RequireAuth가 넘긴 `location.state.from`에서 돌아갈 경로를 만든다.
 * 없거나 로그인 관련 경로면 기본 경로(/setup).
 */
export function redirectTargetFrom(state: unknown): string {
  const from = (state as { from?: FromLocation } | null | undefined)?.from
  if (!from || typeof from.pathname !== 'string') return DEFAULT_AFTER_LOGIN
  if (!isSafeInternalPath(from.pathname) || isAuthPath(from.pathname)) return DEFAULT_AFTER_LOGIN
  const search = typeof from.search === 'string' ? from.search : ''
  const hash = typeof from.hash === 'string' ? from.hash : ''
  return `${from.pathname}${search}${hash}`
}

/** Google 로그인으로 페이지를 떠나기 전에 돌아올 경로와 "로그인 상태 유지" 선택을 저장한다 */
export function savePostLoginRedirect(target: string, rememberMe: boolean): void {
  try {
    if (rememberMe) sessionStorage.setItem(OAUTH_REMEMBER_ME_KEY, 'true')
    else sessionStorage.removeItem(OAUTH_REMEMBER_ME_KEY)
    if (target === DEFAULT_AFTER_LOGIN) sessionStorage.removeItem(POST_LOGIN_REDIRECT_KEY)
    else sessionStorage.setItem(POST_LOGIN_REDIRECT_KEY, target)
  } catch {
    // 저장소를 쓸 수 없으면 기본 경로로 간다
  }
}

/** Google 로그인 전에 고른 "로그인 상태 유지" (없으면 false). 연결 비밀번호를 다시 입력할 수 있으므로 읽어도 지우지 않는다 */
export function oauthRememberMe(): boolean {
  try {
    return sessionStorage.getItem(OAUTH_REMEMBER_ME_KEY) === 'true'
  } catch {
    return false
  }
}

/** 로그인을 마친 뒤 저장해 둔 경로를 꺼내고, Google 로그인 보관값(경로·로그인 상태 유지)을 지운다. 없으면 기본 경로 */
export function consumePostLoginRedirect(): string {
  try {
    const target = sessionStorage.getItem(POST_LOGIN_REDIRECT_KEY)
    sessionStorage.removeItem(POST_LOGIN_REDIRECT_KEY)
    sessionStorage.removeItem(OAUTH_REMEMBER_ME_KEY)
    if (target && isSafeInternalPath(target) && !isAuthPath(target.split(/[?#]/)[0])) return target
  } catch {
    // 저장소를 쓸 수 없으면 기본 경로로 간다
  }
  return DEFAULT_AFTER_LOGIN
}

/** 일반 로그인·Google 연결 확인이 같이 쓰는 잠금 안내 (실패 횟수를 함께 센다, 3-2 문서 1-4) */
export const ACCOUNT_LOCKED_MESSAGE =
  '로그인에 5회 연속 실패해 계정이 30분 동안 잠겼습니다. 30분 후 다시 시도하거나 Google로 로그인해 주세요.'

/** 로그인 화면 `?error=` 코드(OAuth 실패)를 안내 문구로 바꾼다 */
export function oauthErrorMessage(code: string): string {
  switch (code) {
    case 'OAUTH2_EMAIL_NOT_VERIFIED':
      return 'Google에서 이메일 인증을 확인하지 않은 계정은 가입하거나 연결할 수 없습니다. Google 계정의 이메일 인증을 마친 뒤 다시 시도해 주세요.'
    case 'DUPLICATE_EMAIL':
      return '이 이메일로 가입한 계정에 이미 다른 Google 계정이 연결되어 있습니다. 아이디와 비밀번호로 로그인해 주세요.'
    case 'INVALID_OAUTH2_LINK_TOKEN':
      return 'Google 계정 연결 시간이 지났습니다. Google로 다시 로그인해 주세요.'
    case 'INVALID_AUTHORIZATION_CODE':
      return '로그인 시간이 지났습니다. 다시 시도해 주세요.'
    case 'NETWORK_ERROR':
      return clientErrorMessage('NETWORK_ERROR')
    default:
      return 'Google 로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.'
  }
}
