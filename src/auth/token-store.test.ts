import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearTokens,
  announceLogin,
  getAccessToken,
  LEGACY_REFRESH_TOKEN_KEY,
  LOGIN_SIGNAL_KEY,
  LOGOUT_SIGNAL_KEY,
  removeLegacyRefreshToken,
  setTokens,
  subscribeTokens,
} from '@/auth/token-store'
import { tokenResponse } from '@/test/server'

const CHANNEL = 'ai-interview.auth'

/** 저장소 전체에서 토큰 값이 보이는지 (Refresh Token은 쿠키라 JS 저장소에 없어야 한다) */
function storedValues(): string[] {
  return [window.localStorage, window.sessionStorage].flatMap((s) => Object.keys(s).map((k) => s.getItem(k) ?? ''))
}

/** 다른 탭의 BroadcastChannel 메시지를 기다린다 */
function nextMessage(channel: BroadcastChannel): Promise<unknown> {
  return new Promise((resolve) => channel.addEventListener('message', (e) => resolve(e.data), { once: true }))
}

describe('token-store (Refresh Token은 HttpOnly 쿠키)', () => {
  let unsubscribe: (() => void) | null = null
  afterEach(() => {
    unsubscribe?.()
    unsubscribe = null
    vi.unstubAllGlobals()
  })

  it('Access Token은 메모리에만 두고 localStorage·sessionStorage에 아무것도 쓰지 않는다', () => {
    setTokens(tokenResponse(1))
    expect(getAccessToken()).toBe('access-1')
    expect(storedValues()).toEqual([])
  })

  it('이전 버전이 남긴 Refresh Token 키를 두 저장소에서 지우고 다른 값은 남긴다', () => {
    window.localStorage.setItem(LEGACY_REFRESH_TOKEN_KEY, 'legacy')
    window.sessionStorage.setItem(LEGACY_REFRESH_TOKEN_KEY, 'legacy')
    window.localStorage.setItem('other', 'keep')
    removeLegacyRefreshToken()
    expect(window.localStorage.getItem(LEGACY_REFRESH_TOKEN_KEY)).toBeNull()
    expect(window.sessionStorage.getItem(LEGACY_REFRESH_TOKEN_KEY)).toBeNull()
    expect(window.localStorage.getItem('other')).toBe('keep')
  })

  it('로그아웃하면 다른 탭에 BroadcastChannel로 알린다. 만료는 알리지 않는다', async () => {
    const otherTab = new BroadcastChannel(CHANNEL)
    try {
      const received = nextMessage(otherTab)
      clearTokens('expired')
      clearTokens('logout')
      expect(await received).toEqual({ type: 'logout' })
    } finally {
      otherTab.close()
    }
  })

  it('다른 탭의 로그아웃 메시지를 받으면 Access Token을 버리고 external로 알린다', async () => {
    setTokens(tokenResponse(1))
    const listener = vi.fn()
    unsubscribe = subscribeTokens(listener)
    const otherTab = new BroadcastChannel(CHANNEL)
    try {
      otherTab.postMessage({ type: 'logout' })
      await vi.waitFor(() => expect(listener).toHaveBeenCalledWith({ type: 'cleared', reason: 'external' }))
      expect(getAccessToken()).toBeNull()
    } finally {
      otherTab.close()
    }
  })

  it('로그인 성공을 다른 탭에 알리고, 받은 탭은 Access Token을 버리고 external-login으로 알린다', async () => {
    const otherTab = new BroadcastChannel(CHANNEL)
    try {
      const received = nextMessage(otherTab)
      announceLogin()
      expect(await received).toEqual({ type: 'login' })

      setTokens(tokenResponse(1))
      const listener = vi.fn()
      unsubscribe = subscribeTokens(listener)
      otherTab.postMessage({ type: 'login' })
      await vi.waitFor(() => expect(listener).toHaveBeenCalledWith({ type: 'external-login' }))
      expect(getAccessToken()).toBeNull()
      expect(listener).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'cleared' }))
    } finally {
      otherTab.close()
    }
  })

  it('BroadcastChannel이 없으면 로그인 성공도 localStorage 신호 키로 알리고 받는다', () => {
    vi.stubGlobal('BroadcastChannel', undefined)
    announceLogin()
    expect(window.localStorage.getItem(LOGIN_SIGNAL_KEY)).not.toBeNull()

    setTokens(tokenResponse(1))
    const listener = vi.fn()
    unsubscribe = subscribeTokens(listener)
    window.dispatchEvent(new StorageEvent('storage', { key: LOGIN_SIGNAL_KEY, newValue: '1' }))
    expect(listener).toHaveBeenCalledWith({ type: 'external-login' })
    expect(getAccessToken()).toBeNull()
  })

  it('BroadcastChannel이 없으면 localStorage 신호 키로 알리고 받는다', () => {
    vi.stubGlobal('BroadcastChannel', undefined)
    clearTokens('logout')
    expect(window.localStorage.getItem(LOGOUT_SIGNAL_KEY)).not.toBeNull()

    setTokens(tokenResponse(1))
    const listener = vi.fn()
    unsubscribe = subscribeTokens(listener)
    window.dispatchEvent(new StorageEvent('storage', { key: LOGOUT_SIGNAL_KEY, newValue: '1' }))
    expect(listener).toHaveBeenCalledWith({ type: 'cleared', reason: 'external' })
    expect(getAccessToken()).toBeNull()
  })
})
