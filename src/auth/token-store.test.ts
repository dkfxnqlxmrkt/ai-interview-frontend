import { describe, expect, it, vi } from 'vitest'
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  hasRefreshToken,
  REFRESH_TOKEN_KEY,
  setTokens,
  subscribeTokens,
} from '@/auth/token-store'
import { tokenResponse } from '@/test/server'

const local = () => window.localStorage.getItem(REFRESH_TOKEN_KEY)
const session = () => window.sessionStorage.getItem(REFRESH_TOKEN_KEY)

describe('token-store 저장소 선택 (로그인 상태 유지)', () => {
  it('rememberMe true면 localStorage, false면 sessionStorage에만 둔다', () => {
    setTokens(tokenResponse(1), true)
    expect([local(), session()]).toEqual(['refresh-1', null])

    setTokens(tokenResponse(2), false)
    expect([local(), session()]).toEqual([null, 'refresh-2'])
    expect(getRefreshToken()).toBe('refresh-2')
  })

  it('재발급(rememberMe 생략)은 원래 저장소에 그대로 쓴다', () => {
    setTokens(tokenResponse(1), false)
    setTokens(tokenResponse(2))
    expect([local(), session()]).toEqual([null, 'refresh-2'])

    setTokens(tokenResponse(3), true)
    setTokens(tokenResponse(4))
    expect([local(), session()]).toEqual(['refresh-4', null])
  })

  it('유지 안 함 탭의 재발급은 다른 탭이 유지로 저장한 localStorage 토큰을 지우지 않는다', () => {
    setTokens(tokenResponse(1), false)
    // 다른 탭(sessionStorage는 따로)이 유지로 로그인해 localStorage에 썼다
    window.localStorage.setItem(REFRESH_TOKEN_KEY, 'other-tab')
    setTokens(tokenResponse(2))
    expect([local(), session()]).toEqual(['other-tab', 'refresh-2'])
    expect(getRefreshToken()).toBe('refresh-2')
  })

  it('배포 전 localStorage에 있던 토큰을 읽고, 재발급해도 localStorage에 둔다', () => {
    window.localStorage.setItem(REFRESH_TOKEN_KEY, 'legacy')
    expect(hasRefreshToken()).toBe(true)
    expect(getRefreshToken()).toBe('legacy')
    setTokens(tokenResponse(1))
    expect([local(), session()]).toEqual(['refresh-1', null])
  })

  it('clearTokens는 두 저장소를 모두 지운다', () => {
    window.localStorage.setItem(REFRESH_TOKEN_KEY, 'a')
    window.sessionStorage.setItem(REFRESH_TOKEN_KEY, 'b')
    clearTokens('logout')
    expect([local(), session()]).toEqual([null, null])
    expect(getRefreshToken()).toBeNull()
  })

  it('sessionStorage로 로그인한 탭은 다른 탭의 localStorage 로그아웃에 영향받지 않는다', () => {
    setTokens(tokenResponse(1), false)
    const listener = vi.fn()
    const unsubscribe = subscribeTokens(listener)
    window.dispatchEvent(
      new StorageEvent('storage', { key: REFRESH_TOKEN_KEY, newValue: null, storageArea: window.localStorage }),
    )
    expect(listener).not.toHaveBeenCalled()
    expect(getAccessToken()).toBe('access-1')
    unsubscribe()
  })

  it('localStorage로 로그인한 탭은 다른 탭 로그아웃을 따른다', () => {
    setTokens(tokenResponse(1), true)
    const listener = vi.fn()
    const unsubscribe = subscribeTokens(listener)
    window.dispatchEvent(
      new StorageEvent('storage', { key: REFRESH_TOKEN_KEY, newValue: null, storageArea: window.localStorage }),
    )
    expect(listener).toHaveBeenCalledWith({ type: 'cleared', reason: 'external' })
    expect(getAccessToken()).toBeNull()
    unsubscribe()
  })
})
