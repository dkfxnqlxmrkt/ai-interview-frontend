// 토큰 저장소. Access Token은 메모리에만, Refresh Token은 "로그인 상태 유지"를 고르면 localStorage,
// 아니면 sessionStorage(탭·브라우저를 닫으면 사라짐)에 둔다 (5-1 문서 3-1, AIS-86).
// 이 모듈의 쓰기 함수(setTokens, clearTokens)는 API 클라이언트 계층(src/api)에서만 호출한다.
// 토큰 값을 console.*로 남기지 않는다.

import type { TokenResponse } from '@/api/types'

export const REFRESH_TOKEN_KEY = 'ai-interview.refreshToken'

/**
 * 토큰 변경 이벤트.
 * - updated: 로그인·재발급으로 새 토큰 저장
 * - cleared: 토큰 삭제. reason이 expired면 갱신 실패(세션 만료), logout이면 사용자가 로그아웃,
 *   external이면 다른 탭에서 로그아웃(Refresh Token 삭제)
 */
export type TokenEvent = { type: 'updated' } | { type: 'cleared'; reason: TokenClearReason }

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

/** 저장소 객체. 접근 자체가 막히면(사생활 보호 모드 등) null */
function getStorage(name: 'sessionStorage' | 'localStorage'): Storage | null {
  try {
    return window[name]
  } catch {
    return null
  }
}

function storages(): Storage[] {
  return [getStorage('sessionStorage'), getStorage('localStorage')].filter((s) => s !== null)
}

/** Refresh Token이 들어 있는 저장소. 두 곳을 모두 본다(배포 전 localStorage에 둔 토큰 포함) */
function storageHoldingToken(): Storage | null {
  for (const storage of storages()) {
    try {
      if (storage.getItem(REFRESH_TOKEN_KEY) !== null) return storage
    } catch {
      // 저장소 접근 불가(사생활 보호 모드 등)
    }
  }
  return null
}

function readStorage(): string | null {
  try {
    return storageHoldingToken()?.getItem(REFRESH_TOKEN_KEY) ?? null
  } catch {
    return null
  }
}

/**
 * target에 쓴다. removeOthers면 다른 저장소의 토큰은 지운다(로그인). target이 null이면 두 곳 모두 지운다.
 * 재발급은 removeOthers 없이 쓴다: 다른 탭이 "유지"로 로그인해 둔 localStorage 토큰을 지우면 안 된다.
 */
function writeStorage(value: string | null, target: Storage | null, removeOthers = true) {
  for (const storage of storages()) {
    try {
      if (value !== null && storage === target) storage.setItem(REFRESH_TOKEN_KEY, value)
      else if (removeOthers) storage.removeItem(REFRESH_TOKEN_KEY)
    } catch {
      // 저장 실패 시 새로고침 후 복구만 안 될 뿐, 현재 탭 동작에는 영향 없음
    }
  }
}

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

export function getRefreshToken(): string | null {
  return readStorage()
}

export function hasRefreshToken(): boolean {
  return readStorage() !== null
}

/**
 * 로그인·재발급 응답을 저장한다. Rotation이므로 Refresh Token도 항상 교체한다.
 * rememberMe: 로그인 때 고른 값(true → localStorage, false → sessionStorage).
 * 생략(재발급)하면 지금 토큰이 있는 저장소에 그대로 쓴다.
 */
export function setTokens(tokens: TokenResponse, rememberMe?: boolean) {
  accessToken = tokens.accessToken
  accessTokenExpiresAt = Date.now() + tokens.expiresIn * 1000
  const target =
    rememberMe === undefined
      ? (storageHoldingToken() ?? getStorage('localStorage'))
      : getStorage(rememberMe ? 'localStorage' : 'sessionStorage')
  writeStorage(tokens.refreshToken, target, rememberMe !== undefined)
  emit({ type: 'updated' })
}

/** 토큰을 모두(두 저장소 모두) 지우고 구독자에게 알린다. */
export function clearTokens(reason: TokenClearReason) {
  generation++
  accessToken = null
  accessTokenExpiresAt = null
  writeStorage(null, null)
  emit({ type: 'cleared', reason })
}

function readSessionToken(): string | null {
  try {
    return getStorage('sessionStorage')?.getItem(REFRESH_TOKEN_KEY) ?? null
  } catch {
    return null
  }
}

/** 다른 탭에서 Refresh Token이 바뀌거나 지워진 것을 반영한다. */
function handleStorage(event: StorageEvent) {
  if (event.storageArea !== getStorage('localStorage')) return
  // key가 null이면 localStorage.clear()
  if (event.key !== null && event.key !== REFRESH_TOKEN_KEY) return
  // 이 탭이 sessionStorage로 로그인했으면 다른 탭의 localStorage 변화와 무관하다
  if (readSessionToken() !== null) return
  if (event.newValue === null) {
    // 다른 탭에서 로그아웃 → 이 탭의 Access Token도 버린다
    generation++
    accessToken = null
    accessTokenExpiresAt = null
    emit({ type: 'cleared', reason: 'external' })
  }
  // 다른 탭이 재발급해 Refresh Token이 바뀐 경우: 이 탭의 Access Token은 만료 전까지 유효하고,
  // 다음 갱신 때 저장소에서 새 Refresh Token을 읽으므로 따로 처리하지 않는다.
}

/** 토큰 변경을 구독한다. 반환 함수로 해제한다. */
export function subscribeTokens(listener: Listener): () => void {
  if (listeners.size === 0) window.addEventListener('storage', handleStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('storage', handleStorage)
  }
}
