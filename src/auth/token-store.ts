// 토큰 저장소. Access Token은 메모리에만 둔다. Refresh Token은 backend가 HttpOnly 쿠키(ais_refresh_token)로 주고
// 브라우저가 /api/v1/auth/* 요청에 알아서 실으므로 JS는 다루지 않는다 (3-2 문서 1-1 "쿠키", AIS-86).
// 이 모듈의 쓰기 함수(setTokens, clearTokens)는 API 클라이언트 계층(src/api)에서만 호출한다.
// 토큰 값을 console.*로 남기지 않는다.

import type { TokenResponse } from '@/api/types'

/** 쿠키 방식 전(AIS-86 이전)에 Refresh Token을 두던 저장소 키. 값은 쓰지 않고 지우기만 한다 */
export const LEGACY_REFRESH_TOKEN_KEY = 'ai-interview.refreshToken'

/** BroadcastChannel이 없을 때 다른 탭에 로그아웃을 알리는 localStorage 신호 키 (값은 시각, 토큰 아님) */
export const LOGOUT_SIGNAL_KEY = 'ai-interview.logout'

/** BroadcastChannel이 없을 때 다른 탭에 로그인 성공을 알리는 localStorage 신호 키 (값은 시각, 토큰 아님) */
export const LOGIN_SIGNAL_KEY = 'ai-interview.login'

/** 서버 로그아웃이 실패해 쿠키가 남았을 수 있다는 표시 (값은 토큰이 아님). 있으면 시작할 때 복구 대신 로그아웃을 다시 한다 */
export const LOGOUT_PENDING_KEY = 'ai-interview.logout-pending'

const AUTH_CHANNEL_NAME = 'ai-interview.auth'

/**
 * 토큰 변경 이벤트.
 * - updated: 로그인·재발급으로 새 토큰 저장
 * - cleared: 토큰 삭제. reason이 expired면 갱신 실패(세션 만료), logout이면 사용자가 로그아웃(비밀번호 변경 포함),
 *   external이면 다른 탭에서 로그아웃
 * - external-login: 다른 탭이 로그인했다(다른 계정일 수 있음). Access Token은 이미 버렸으니 쿠키로 다시 받는다
 */
export type TokenEvent =
  { type: 'updated' } | { type: 'cleared'; reason: TokenClearReason } | { type: 'external-login' }

export type TokenClearReason = 'expired' | 'logout' | 'external'

type Listener = (event: TokenEvent) => void

let accessToken: string | null = null
/** Access Token 만료 시각(epoch ms). 선제 갱신이 필요할 때 쓴다 */
let accessTokenExpiresAt: number | null = null
const listeners = new Set<Listener>()
/**
 * 토큰 세대. 토큰이 지워질 때마다(로그아웃·만료·다른 탭 로그아웃) 1 증가한다.
 * 진행 중인 갱신 요청이 응답을 받기 전에 로그아웃되었는지 판단하는 데 쓴다.
 */
let generation = 0

let channel: BroadcastChannel | null = null

function emit(event: TokenEvent) {
  for (const listener of [...listeners]) listener(event)
}

export function getAccessToken(): string | null {
  return accessToken
}

export function getAccessTokenExpiresAt(): number | null {
  return accessTokenExpiresAt
}

/** 현재 토큰 세대. 비동기 작업 전후 값이 다르면 그 사이 토큰이 지워진 것이다. */
export function getTokenGeneration(): number {
  return generation
}

/** 로그인·재발급 응답의 Access Token을 저장한다. Refresh Token은 응답 쿠키로 브라우저가 바꾼다. */
export function setTokens(tokens: TokenResponse) {
  accessToken = tokens.accessToken
  accessTokenExpiresAt = Date.now() + tokens.expiresIn * 1000
  // 새로 로그인했으면 남은 로그아웃 표시는 의미가 없다
  setLogoutPending(false)
  emit({ type: 'updated' })
}

export function isLogoutPending(): boolean {
  try {
    return window.localStorage.getItem(LOGOUT_PENDING_KEY) !== null
  } catch {
    return false
  }
}

export function setLogoutPending(pending: boolean) {
  try {
    if (pending) window.localStorage.setItem(LOGOUT_PENDING_KEY, '1')
    else window.localStorage.removeItem(LOGOUT_PENDING_KEY)
  } catch {
    // 저장소를 쓸 수 없으면 표시 없이 진행한다
  }
}

function dropAccessToken(reason: TokenClearReason) {
  generation++
  accessToken = null
  accessTokenExpiresAt = null
  emit({ type: 'cleared', reason })
}

/** Access Token을 지우고 구독자에게 알린다. 로그아웃이면 다른 탭에도 알린다(쿠키는 브라우저 공용이라 그 탭도 끝났다). */
export function clearTokens(reason: TokenClearReason) {
  dropAccessToken(reason)
  if (reason === 'logout') broadcast('logout')
}

/** 로그인 성공(로그인·코드 교환·연결 확인)을 다른 탭에 알린다. 쿠키가 바뀌었으니 그 탭도 다시 받아야 한다 (5-1 3-1) */
export function announceLogin() {
  broadcast('login')
}

function broadcast(type: 'logout' | 'login') {
  if (typeof BroadcastChannel === 'function') {
    // 구독 중이 아니어도 다른 탭이 듣는 채널로 보낸다 (보낸 채널은 자기 메시지를 받지 않는다)
    const sender = channel ?? new BroadcastChannel(AUTH_CHANNEL_NAME)
    sender.postMessage({ type })
    if (sender !== channel) sender.close()
    return
  }
  try {
    // 값이 바뀌어야 다른 탭에 storage 이벤트가 가므로 시각을 쓴다
    window.localStorage.setItem(type === 'logout' ? LOGOUT_SIGNAL_KEY : LOGIN_SIGNAL_KEY, String(Date.now()))
  } catch {
    // 저장소를 쓸 수 없으면 다른 탭은 다음 요청의 401로 알게 된다
  }
}

/** 다른 탭의 로그인: 이 탭의 Access Token(이전 계정일 수 있음)을 버린다. 세대는 그대로 둔다(로그아웃이 아니다) */
function receiveLogin() {
  accessToken = null
  accessTokenExpiresAt = null
  emit({ type: 'external-login' })
}

function handleChannelMessage(event: MessageEvent) {
  const type = (event.data as { type?: unknown } | null)?.type
  if (type === 'logout') dropAccessToken('external')
  else if (type === 'login') receiveLogin()
}

function handleStorage(event: StorageEvent) {
  if (event.newValue === null) return
  if (event.key === LOGOUT_SIGNAL_KEY) dropAccessToken('external')
  else if (event.key === LOGIN_SIGNAL_KEY) receiveLogin()
}

/** 이전 버전이 저장소에 남긴 Refresh Token을 지운다 (값은 쓰지 않는다) */
export function removeLegacyRefreshToken() {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    try {
      window[name].removeItem(LEGACY_REFRESH_TOKEN_KEY)
    } catch {
      // 저장소 접근 불가(사생활 보호 모드 등)
    }
  }
}

/** 토큰 변경을 구독한다. 구독자가 있는 동안 다른 탭의 로그아웃을 듣는다. 반환 함수로 해제한다. */
export function subscribeTokens(listener: Listener): () => void {
  if (listeners.size === 0) {
    if (typeof BroadcastChannel === 'function') {
      channel = new BroadcastChannel(AUTH_CHANNEL_NAME)
      channel.addEventListener('message', handleChannelMessage)
    } else {
      window.addEventListener('storage', handleStorage)
    }
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    if (channel !== null) {
      channel.close()
      channel = null
    } else {
      window.removeEventListener('storage', handleStorage)
    }
  }
}
