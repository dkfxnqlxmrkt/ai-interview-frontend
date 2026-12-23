import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as authApi from '@/api/auth'
import type { SignupRequest, TokenResponse, UpdateUserRequest, UserResponse } from '@/api/types'
import { getMe, updateMe } from '@/api/users'
import { AuthContext, type AuthContextValue, type AuthStatus } from '@/auth/auth-context'
import { SignupLoginFailedError } from '@/auth/signup-error'
import { getTokenGeneration, isLogoutPending, removeLegacyRefreshToken, subscribeTokens } from '@/auth/token-store'
import { clearAnswerDrafts } from '@/lib/answer-draft'

type AuthState = {
  status: AuthStatus
  user: UserResponse | null
}

const UNAUTHENTICATED: AuthState = { status: 'unauthenticated', user: null }

// 시작할 때 Refresh Token 쿠키로 한 번 복구를 시도한다(쿠키 유무는 JS가 알 수 없다). 401이면 로그아웃 상태다.
// StrictMode에서 effect가 두 번 돌아도 같은 Promise를 기다리게 한다 (같은 토큰을 두 번 쓰면 재사용 탐지로 전부 폐기된다)
let restoreInFlight: Promise<UserResponse | null> | null = null

function restoreSession(): Promise<UserResponse | null> {
  if (restoreInFlight === null) {
    // 지난 로그아웃이 서버에 닿지 않았으면 쿠키가 남았을 수 있다. 복구하지 않고 로그아웃을 다시 보낸다
    const restored = isLogoutPending() ? authApi.logout().then(() => null) : authApi.refresh().then(() => getMe())
    restoreInFlight = restored
      .catch(() => {
        // 인증 실패(쿠키 없음·만료)면 로그아웃 상태. 네트워크·5xx여도 쿠키는 남으므로 다음 새로고침에 다시 복구한다.
        return null
      })
      .finally(() => {
        restoreInFlight = null
      })
  }
  return restoreInFlight
}

// OAuth 일회용 코드 교환. 같은 코드로 두 번 요청하면 401 INVALID_AUTHORIZATION_CODE이므로 코드별로 한 번만 보낸다.
const oauthExchanges = new Map<string, Promise<TokenResponse>>()

function exchangeOnce(code: string, rememberMe: boolean): Promise<TokenResponse> {
  let pending = oauthExchanges.get(code)
  if (pending === undefined) {
    pending = authApi.exchangeOAuthCode(code, rememberMe)
    oauthExchanges.set(code, pending)
  }
  return pending
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null })
  const userRef = useRef<UserResponse | null>(null)
  useEffect(() => {
    userRef.current = state.user
  }, [state.user])

  // 갱신 실패·로그아웃·다른 탭 로그아웃으로 토큰이 지워지면 로그아웃 상태로 바꾼다.
  // 다른 탭이 로그인하면 쿠키로 토큰을 다시 받고 사용자를 다시 불러온다(5-1 3-1). 갱신 401이면 cleared로 로그아웃된다.
  useEffect(
    () =>
      subscribeTokens((event) => {
        if (event.type === 'external-login') {
          const generation = getTokenGeneration()
          void authApi
            .refresh()
            .then(() => getMe())
            .then((user) => {
              // 그 사이 로그아웃했으면 늦은 응답으로 되살리지 않는다
              if (getTokenGeneration() !== generation) return
              // 다른 계정이면 이전 사용자가 이 탭에 보관한 답변을 지운다 (SSE는 userId가 바뀌어 다시 구독한다)
              const previous = userRef.current
              if (previous !== null && previous.userId !== user.userId) clearAnswerDrafts()
              setState({ status: 'authenticated', user })
            })
            .catch(() => undefined)
          return
        }
        if (event.type !== 'cleared') return
        // 로그아웃(다른 탭 포함)하면 이 탭에 보관한 면접 답변도 지운다. 만료는 다시 로그인해 이어할 수 있어 남긴다
        if (event.reason !== 'expired') clearAnswerDrafts()
        setState(UNAUTHENTICATED)
      }),
    [],
  )

  // 마운트 시 refresh → getMe로 복구를 시도한다.
  useEffect(() => {
    removeLegacyRefreshToken()
    let cancelled = false
    void restoreSession().then((user) => {
      if (cancelled) return
      // 복구 중에 사용자가 직접 로그인·로그아웃했다면 그 결과를 덮어쓰지 않는다
      setState((prev) =>
        prev.status !== 'loading' ? prev : user ? { status: 'authenticated', user } : UNAUTHENTICATED,
      )
    })
    return () => {
      cancelled = true
    }
  }, [])

  /** 토큰을 받은 직후 프로필을 불러온다. 실패하면 받은 토큰을 폐기해 반쯤 로그인된 상태를 남기지 않는다. */
  const loadUserAfterLogin = useCallback(async (): Promise<UserResponse> => {
    try {
      const user = await getMe()
      setState({ status: 'authenticated', user })
      return user
    } catch (error) {
      await authApi.logout()
      throw error
    }
  }, [])

  const loginWithPassword = useCallback(
    async (loginId: string, password: string, rememberMe: boolean) => {
      await authApi.login({ loginId, password, rememberMe })
      return loadUserAfterLogin()
    },
    [loadUserAfterLogin],
  )

  const signup = useCallback(
    async (request: SignupRequest, rememberMe: boolean) => {
      // 가입 자체 실패는 ApiError 그대로 던진다
      await authApi.signup(request)
      // 가입 이후 단계(자동 로그인·프로필 조회) 실패는 가입 실패와 구분한다
      try {
        await authApi.login({ loginId: request.loginId, password: request.password, rememberMe })
        return await loadUserAfterLogin()
      } catch (error) {
        throw new SignupLoginFailedError(request.loginId, error)
      }
    },
    [loadUserAfterLogin],
  )

  const completeOAuthLogin = useCallback(
    async (code: string, rememberMe: boolean) => {
      await exchangeOnce(code, rememberMe)
      return loadUserAfterLogin()
    },
    [loadUserAfterLogin],
  )

  const completeOAuthLink = useCallback(
    async (linkToken: string, password: string, rememberMe: boolean) => {
      await authApi.linkOAuthAccount({ linkToken, password, rememberMe })
      return loadUserAfterLogin()
    },
    [loadUserAfterLogin],
  )

  const logout = useCallback(async () => {
    await authApi.logout()
    setState(UNAUTHENTICATED)
  }, [])

  const refreshUser = useCallback(async (options: { signal?: AbortSignal } = {}) => {
    const user = await getMe(options)
    setState({ status: 'authenticated', user })
    return user
  }, [])

  const updateProfile = useCallback(async (request: UpdateUserRequest) => {
    const user = await updateMe(request)
    // 저장 중 로그아웃했다면 사용자를 되살리지 않는다
    setState((prev) => (prev.status === 'authenticated' ? { status: 'authenticated', user } : prev))
    return user
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      status: state.status,
      user: state.user,
      loginWithPassword,
      signup,
      completeOAuthLogin,
      completeOAuthLink,
      logout,
      refreshUser,
      updateProfile,
    }),
    [state, loginWithPassword, signup, completeOAuthLogin, completeOAuthLink, logout, refreshUser, updateProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
