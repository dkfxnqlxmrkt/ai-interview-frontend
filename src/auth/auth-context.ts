import { createContext, useContext } from 'react'
import type { SignupRequest, UpdateUserRequest, UserResponse } from '@/api/types'

/**
 * - loading: 새로고침 후 Refresh Token으로 로그인 상태를 복구하는 중
 * - authenticated: user가 있음
 * - unauthenticated: 로그인 필요
 */
export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

export type AuthContextValue = {
  status: AuthStatus
  user: UserResponse | null
  /** 일반 로그인 후 프로필까지 불러온다. 실패 시 ApiError (INVALID_CREDENTIALS, ACCOUNT_LOCKED, INVALID_INPUT 등) */
  /** rememberMe: 로그인 상태 유지 (true면 localStorage, 아니면 sessionStorage에 저장) */
  loginWithPassword: (loginId: string, password: string, rememberMe: boolean) => Promise<UserResponse>
  /**
   * 회원가입 후 같은 아이디·비밀번호로 자동 로그인한다.
   * 가입 실패: ApiError (INVALID_INPUT, DUPLICATE_LOGIN_ID, DUPLICATE_EMAIL, EMAIL_NOT_VERIFIED)
   * 가입은 성공(201)했지만 자동 로그인·프로필 조회가 실패: SignupLoginFailedError(`@/auth/signup-error`).
   *   loginId·cause(원래 에러)를 담는다. 화면은 가입 완료 + 로그인 안내를 보여주고 재가입을 막는다.
   */
  signup: (request: SignupRequest, rememberMe: boolean) => Promise<UserResponse>
  /** OAuth 콜백 코드 교환 후 프로필을 불러온다. 같은 코드는 한 번만 교환한다(StrictMode 이중 effect 대비). 실패: INVALID_AUTHORIZATION_CODE */
  completeOAuthLogin: (code: string, rememberMe: boolean) => Promise<UserResponse>
  /** Google 계정 연결 확인(linkToken + 기존 비밀번호) 후 프로필을 불러온다. 실패: INVALID_OAUTH2_LINK_TOKEN, INVALID_CREDENTIALS, ACCOUNT_LOCKED, DUPLICATE_EMAIL */
  completeOAuthLink: (linkToken: string, password: string, rememberMe: boolean) => Promise<UserResponse>
  /** 서버 Refresh Token 폐기(실패해도 무시) 후 로컬 토큰 삭제 */
  logout: () => Promise<void>
  /** 프로필을 다시 불러와 user를 바꾼다. signal로 취소하면 ApiError(ABORTED) */
  refreshUser: (options?: { signal?: AbortSignal }) => Promise<UserResponse>
  /** 프로필을 수정하고 응답으로 user를 바꾼다. 실패: ApiError (INVALID_INPUT, DUPLICATE_PHONE_NUMBER 등) */
  updateProfile: (request: UpdateUserRequest) => Promise<UserResponse>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
