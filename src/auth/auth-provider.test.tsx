import { useEffect } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { isApiError } from '@/api/errors'
import type { SignupRequest } from '@/api/types'
import { AuthProvider } from '@/auth/auth-provider'
import { useAuth, type AuthContextValue } from '@/auth/auth-context'
import { isSignupLoginFailedError, SignupLoginFailedError } from '@/auth/signup-error'
import { login } from '@/api/auth'
import {
  clearTokens,
  getAccessToken,
  isLogoutPending,
  LEGACY_REFRESH_TOKEN_KEY,
  LOGOUT_PENDING_KEY,
} from '@/auth/token-store'
import { loadAnswerDraft, saveAnswerDraft } from '@/lib/answer-draft'
import { errorResponse, http, HttpResponse, meResponse, server, tokenResponse, url } from '@/test/server'

function Probe() {
  const { status, user, logout } = useAuth()
  return (
    <div>
      <p>상태: {status}</p>
      <p>사용자: {user?.name ?? '없음'}</p>
      <button onClick={() => void logout()}>로그아웃</button>
    </div>
  )
}

function renderProvider() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  )
}

describe('AuthProvider', () => {
  it('시작할 때 /refresh를 한 번 시도하고, 쿠키가 없으면(401) unauthenticated가 된다', async () => {
    let refreshCalls = 0
    server.use(
      http.post(url('/api/v1/auth/refresh'), () => {
        refreshCalls++
        return errorResponse(401, 'INVALID_TOKEN')
      }),
    )
    renderProvider()
    expect(screen.getByText('상태: loading')).toBeInTheDocument()
    expect(await screen.findByText('상태: unauthenticated')).toBeInTheDocument()
    expect(screen.getByText('사용자: 없음')).toBeInTheDocument()
    expect(refreshCalls).toBe(1)
  })

  it('시작할 때 이전 버전이 저장소에 남긴 Refresh Token을 지운다', async () => {
    window.localStorage.setItem(LEGACY_REFRESH_TOKEN_KEY, 'legacy')
    window.sessionStorage.setItem(LEGACY_REFRESH_TOKEN_KEY, 'legacy')
    renderProvider()
    await screen.findByText('상태: unauthenticated')
    expect(window.localStorage.getItem(LEGACY_REFRESH_TOKEN_KEY)).toBeNull()
    expect(window.sessionStorage.getItem(LEGACY_REFRESH_TOKEN_KEY)).toBeNull()
  })

  it('Refresh Token 쿠키가 있으면 본문 없는 refresh → me로 복구해 authenticated가 된다', async () => {
    let refreshBody: unknown
    server.use(
      http.post(url('/api/v1/auth/refresh'), async ({ request }) => {
        refreshBody = await request.text()
        return HttpResponse.json(tokenResponse(1))
      }),
      http.get(url('/api/v1/users/me'), ({ request }) =>
        request.headers.get('Authorization') === 'Bearer access-1'
          ? HttpResponse.json(meResponse)
          : errorResponse(401, 'INVALID_TOKEN'),
      ),
    )
    renderProvider()
    expect(screen.getByText('상태: loading')).toBeInTheDocument()
    expect(await screen.findByText('상태: authenticated')).toBeInTheDocument()
    expect(screen.getByText('사용자: 홍길동')).toBeInTheDocument()
    expect(refreshBody).toBe('')
    expect(getAccessToken()).toBe('access-1')
  })

  it('복구 중 Refresh Token이 거부되면 unauthenticated가 되고 토큰이 지워진다', async () => {
    server.use(http.post(url('/api/v1/auth/refresh'), () => errorResponse(401, 'INVALID_TOKEN')))
    renderProvider()
    expect(await screen.findByText('상태: unauthenticated')).toBeInTheDocument()
    expect(getAccessToken()).toBeNull()
  })

  it('복구 중 네트워크 오류면 unauthenticated가 된다 (쿠키는 남아 다음 새로고침에 다시 복구한다)', async () => {
    server.use(http.post(url('/api/v1/auth/refresh'), () => HttpResponse.error()))
    renderProvider()
    expect(await screen.findByText('상태: unauthenticated')).toBeInTheDocument()
  })

  it('로그아웃하면 본문 없이 서버에 폐기를 요청하고 토큰·사용자를 지운다', async () => {
    let logoutBody: unknown
    server.use(
      http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(tokenResponse(1))),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
      http.post(url('/api/v1/auth/logout'), async ({ request }) => {
        logoutBody = await request.text()
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderProvider()
    await screen.findByText('상태: authenticated')
    await userEvent.click(screen.getByRole('button', { name: '로그아웃' }))
    expect(await screen.findByText('상태: unauthenticated')).toBeInTheDocument()
    expect(screen.getByText('사용자: 없음')).toBeInTheDocument()
    expect(logoutBody).toBe('')
    expect(getAccessToken()).toBeNull()
  })

  it('로그아웃하면 보관한 면접 답변을 지우고, 로그인 만료면 다시 로그인해 이어하도록 남긴다', async () => {
    renderProvider()
    // 시작 때 복구(/refresh)가 끝난 뒤에 본다 (진행 중인 복구는 모듈 상태라 다음 테스트로 새면 안 된다)
    await screen.findByText('상태: unauthenticated')
    saveAnswerDraft(42, 100, '답변')
    act(() => clearTokens('expired'))
    expect(loadAnswerDraft(42, 100)).toBe('답변')
    act(() => clearTokens('logout'))
    expect(loadAnswerDraft(42, 100)).toBe('')
  })

  it('서버 로그아웃이 실패해도 로컬 토큰과 사용자는 지워진다', async () => {
    server.use(
      http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(tokenResponse(1))),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
      http.post(url('/api/v1/auth/logout'), () => HttpResponse.error()),
    )
    renderProvider()
    await screen.findByText('상태: authenticated')
    await userEvent.click(screen.getByRole('button', { name: '로그아웃' }))
    await waitFor(() => expect(screen.getByText('상태: unauthenticated')).toBeInTheDocument())
    expect(getAccessToken()).toBeNull()
  })

  it('서버 로그아웃이 실패하면 표시를 남기고, 다음 시작 때 복구 대신 로그아웃을 다시 보낸다', async () => {
    const calls: string[] = []
    server.use(
      http.post(url('/api/v1/auth/refresh'), () => {
        calls.push('refresh')
        return HttpResponse.json(tokenResponse(1))
      }),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
      http.post(url('/api/v1/auth/logout'), () => {
        calls.push('logout')
        return calls.filter((c) => c === 'logout').length === 1
          ? HttpResponse.error()
          : new HttpResponse(null, { status: 204 })
      }),
    )
    const first = renderProvider()
    await screen.findByText('상태: authenticated')
    await userEvent.click(screen.getByRole('button', { name: '로그아웃' }))
    await screen.findByText('상태: unauthenticated')
    expect(isLogoutPending()).toBe(true)
    first.unmount()

    // 새로고침: 남았을 수 있는 쿠키로 다시 로그인하지 않는다
    renderProvider()
    expect(await screen.findByText('상태: unauthenticated')).toBeInTheDocument()
    await waitFor(() => expect(isLogoutPending()).toBe(false))
    expect(calls).toEqual(['refresh', 'logout', 'logout'])
  })

  it('새로 로그인하면 남은 로그아웃 표시를 지운다', async () => {
    window.localStorage.setItem(LOGOUT_PENDING_KEY, '1')
    server.use(
      http.post(url('/api/v1/auth/logout'), () => HttpResponse.error()),
      http.post(url('/api/v1/auth/login'), () => HttpResponse.json(tokenResponse(1))),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
    )
    await login({ loginId: 'tester', password: 'password1!' })
    expect(isLogoutPending()).toBe(false)
  })

  describe('다른 탭의 로그인 (5-1 3-1)', () => {
    const CHANNEL = 'ai-interview.auth'

    /** 다른 탭이 로그인해 쿠키가 바뀐 상황: 이후 refresh·me는 그 계정으로 답한다 */
    function loginElsewhere(user: typeof meResponse) {
      server.use(
        http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(tokenResponse(2))),
        http.get(url('/api/v1/users/me'), () => HttpResponse.json(user)),
      )
      const otherTab = new BroadcastChannel(CHANNEL)
      otherTab.postMessage({ type: 'login' })
      otherTab.close()
    }

    it('로그인 화면에 있던 탭은 쿠키로 토큰을 받아 authenticated가 된다', async () => {
      renderProvider()
      await screen.findByText('상태: unauthenticated')
      loginElsewhere(meResponse)
      expect(await screen.findByText('상태: authenticated')).toBeInTheDocument()
      expect(screen.getByText('사용자: 홍길동')).toBeInTheDocument()
      expect(getAccessToken()).toBe('access-2')
    })

    it('다른 계정으로 바뀌면 사용자를 바꾸고 이전 사용자의 답변 보관을 지운다', async () => {
      server.use(
        http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(tokenResponse(1))),
        http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
      )
      renderProvider()
      await screen.findByText('사용자: 홍길동')
      saveAnswerDraft(42, 100, '답변')
      loginElsewhere({ ...meResponse, userId: 2, name: '김철수' })
      expect(await screen.findByText('사용자: 김철수')).toBeInTheDocument()
      expect(loadAnswerDraft(42, 100)).toBe('')
    })

    it('같은 계정이면 답변 보관을 그대로 둔다', async () => {
      server.use(
        http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(tokenResponse(1))),
        http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
      )
      renderProvider()
      await screen.findByText('상태: authenticated')
      saveAnswerDraft(42, 100, '답변')
      loginElsewhere(meResponse)
      await waitFor(() => expect(getAccessToken()).toBe('access-2'))
      expect(screen.getByText('상태: authenticated')).toBeInTheDocument()
      expect(loadAnswerDraft(42, 100)).toBe('답변')
    })

    it('다시 받는 사이 로그아웃하면 늦은 응답으로 로그인 상태를 되살리지 않는다', async () => {
      let releaseMe: () => void = () => undefined
      renderProvider()
      await screen.findByText('상태: unauthenticated')
      server.use(
        http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(tokenResponse(2))),
        http.get(url('/api/v1/users/me'), async () => {
          await new Promise<void>((resolve) => (releaseMe = resolve))
          return HttpResponse.json(meResponse)
        }),
      )
      const otherTab = new BroadcastChannel(CHANNEL)
      otherTab.postMessage({ type: 'login' })
      otherTab.close()
      await waitFor(() => expect(getAccessToken()).toBe('access-2'))
      act(() => clearTokens('logout'))
      releaseMe()
      await new Promise((r) => setTimeout(r, 50))
      expect(screen.getByText('상태: unauthenticated')).toBeInTheDocument()
    })

    it('다시 받기가 거절되면(401) unauthenticated가 된다', async () => {
      server.use(
        http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(tokenResponse(1))),
        http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
      )
      renderProvider()
      await screen.findByText('상태: authenticated')
      server.use(http.post(url('/api/v1/auth/refresh'), () => errorResponse(401, 'INVALID_TOKEN')))
      const otherTab = new BroadcastChannel(CHANNEL)
      otherTab.postMessage({ type: 'login' })
      otherTab.close()
      expect(await screen.findByText('상태: unauthenticated')).toBeInTheDocument()
    })

    it('로그인한 탭은 다른 탭에 알리고 자기 알림은 받지 않는다', async () => {
      server.use(
        http.post(url('/api/v1/auth/login'), () => HttpResponse.json(tokenResponse(1))),
        http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
      )
      let refreshes = 0
      server.use(
        http.post(url('/api/v1/auth/refresh'), () => {
          refreshes++
          return errorResponse(401, 'INVALID_TOKEN')
        }),
      )
      renderProvider()
      await screen.findByText('상태: unauthenticated')
      const otherTab = new BroadcastChannel(CHANNEL)
      const received = new Promise((resolve) =>
        otherTab.addEventListener('message', (e) => resolve(e.data), { once: true }),
      )
      try {
        await act(() => login({ loginId: 'tester', password: 'password1!' }))
        expect(await received).toEqual({ type: 'login' })
        expect(getAccessToken()).toBe('access-1')
        expect(refreshes).toBe(1)
      } finally {
        otherTab.close()
      }
    })
  })

  describe('signup', () => {
    const request: SignupRequest = {
      loginId: 'newuser',
      password: 'Passw0rd!',
      name: '김신입',
      email: 'new@example.com',
    }

    function renderCapture() {
      let captured: AuthContextValue | null = null
      // 렌더 중 외부 변수를 바꾸지 않도록 effect에서 컨텍스트 값을 넘긴다
      function Capture({ onValue }: { onValue: (value: AuthContextValue) => void }) {
        const auth = useAuth()
        useEffect(() => onValue(auth), [auth, onValue])
        return null
      }
      render(
        <AuthProvider>
          <Capture
            onValue={(value) => {
              captured = value
            }}
          />
        </AuthProvider>,
      )
      if (captured === null) throw new Error('AuthContext 없음')
      return captured as AuthContextValue
    }

    async function catchAny(promise: Promise<unknown>): Promise<unknown> {
      try {
        await promise
      } catch (e) {
        return e
      }
      throw new Error('에러가 발생해야 한다')
    }

    it('가입 성공 후 로그인이 실패하면 SignupLoginFailedError를 던진다', async () => {
      server.use(
        http.post(url('/api/v1/auth/signup'), () => HttpResponse.json({ userId: 7 }, { status: 201 })),
        http.post(url('/api/v1/auth/login'), () => errorResponse(500, 'INTERNAL_ERROR')),
      )
      const auth = renderCapture()
      const error = await catchAny(auth.signup(request, false))
      expect(error).toBeInstanceOf(SignupLoginFailedError)
      expect(isSignupLoginFailedError(error)).toBe(true)
      if (!isSignupLoginFailedError(error)) return
      expect(error.loginId).toBe('newuser')
      expect(error.message).toBe('가입은 완료되었습니다. 로그인해 주세요.')
      expect(isApiError(error.cause)).toBe(true)
      expect(getAccessToken()).toBeNull()
    })

    it('가입 자체가 DUPLICATE_LOGIN_ID면 ApiError를 던진다', async () => {
      let loginCalls = 0
      server.use(
        http.post(url('/api/v1/auth/signup'), () => errorResponse(409, 'DUPLICATE_LOGIN_ID')),
        http.post(url('/api/v1/auth/login'), () => {
          loginCalls++
          return HttpResponse.json(tokenResponse(1))
        }),
      )
      const auth = renderCapture()
      const error = await catchAny(auth.signup(request, false))
      expect(isSignupLoginFailedError(error)).toBe(false)
      expect(isApiError(error)).toBe(true)
      if (!isApiError(error)) return
      expect(error.code).toBe('DUPLICATE_LOGIN_ID')
      expect(loginCalls).toBe(0)
    })
  })
})
