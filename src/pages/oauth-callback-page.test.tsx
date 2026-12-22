import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { routes } from '@/routes'
import { getRefreshToken, REFRESH_TOKEN_KEY } from '@/auth/token-store'
import { oauthRememberMe, savePostLoginRedirect } from '@/components/login/login-redirect'
import { errorResponse, http, HttpResponse, meResponse, server, tokenResponse, url } from '@/test/server'

function renderAt(path: string, { strict = false } = {}) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    strict ? (
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>
    ) : (
      <RouterProvider router={router} />
    ),
  )
  return router
}

// 같은 코드를 두 번 교환하면 안 되므로 테스트마다 다른 코드를 쓴다 (AuthProvider가 코드별로 교환을 기억한다)
describe('/oauth2/callback', () => {
  it('StrictMode(effect 이중 실행)에서도 코드 교환은 한 번이고 /setup으로 이동한다', async () => {
    let exchanges = 0
    let body: unknown
    server.use(
      http.post(url('/api/v1/auth/oauth2/token'), async ({ request }) => {
        exchanges++
        body = await request.json()
        return HttpResponse.json(tokenResponse(1))
      }),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
    )
    const router = renderAt('/oauth2/callback?code=strict-code', { strict: true })
    await waitFor(() => expect(router.state.location.pathname).toBe('/setup'))
    expect(exchanges).toBe(1)
    expect(body).toEqual({ code: 'strict-code', rememberMe: false })
    expect(router.state.location.search).toBe('')
    expect(getRefreshToken()).toBe('refresh-1')
  })

  it('Google 로그인 전에 고른 로그인 상태 유지를 코드 교환에 보내고 localStorage에 저장한다', async () => {
    let body: unknown
    server.use(
      http.post(url('/api/v1/auth/oauth2/token'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(tokenResponse(1))
      }),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
    )
    savePostLoginRedirect('/setup', true)
    const router = renderAt('/oauth2/callback?code=remember-code')
    await waitFor(() => expect(router.state.location.pathname).toBe('/setup'))
    expect(body).toEqual({ code: 'remember-code', rememberMe: true })
    expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('refresh-1')
    expect(window.sessionStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull()
    expect(oauthRememberMe()).toBe(false)
  })

  it('교환 성공 후 /setup 화면을 보여준다', async () => {
    server.use(
      http.post(url('/api/v1/auth/oauth2/token'), () => HttpResponse.json(tokenResponse(1))),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
    )
    renderAt('/oauth2/callback?code=ok-code')
    expect(await screen.findByRole('heading', { name: '면접 설정 및 장비 점검' })).toBeInTheDocument()
  })

  it('?error=X 이면 서버 호출 없이 /login?error=X 로 이동하고 안내를 보여준다', async () => {
    const router = renderAt('/oauth2/callback?error=OAUTH2_EMAIL_NOT_VERIFIED')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?error=OAUTH2_EMAIL_NOT_VERIFIED')
    expect(await screen.findByText('Google 로그인 실패')).toBeInTheDocument()
    expect(screen.getByText(/이메일 인증을 확인하지 않은 계정은 가입하거나 연결할 수 없습니다/)).toBeInTheDocument()
  })

  it('code도 error도 없으면 /login?error=OAUTH2_LOGIN_FAILED 로 이동한다', async () => {
    const router = renderAt('/oauth2/callback')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?error=OAUTH2_LOGIN_FAILED')
  })

  it('교환이 401 INVALID_AUTHORIZATION_CODE로 실패하면 /login?error=INVALID_AUTHORIZATION_CODE 로 이동한다', async () => {
    server.use(
      http.post(url('/api/v1/auth/oauth2/token'), () =>
        errorResponse(401, 'INVALID_AUTHORIZATION_CODE', '유효하지 않은 코드입니다.'),
      ),
    )
    const router = renderAt('/oauth2/callback?code=bad-code')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?error=INVALID_AUTHORIZATION_CODE')
    expect(await screen.findByText('로그인 시간이 지났습니다. 다시 시도해 주세요.')).toBeInTheDocument()
    expect(getRefreshToken()).toBeNull()
  })

  it('프로필 조회가 실패하면 토큰을 폐기하고 로그인 화면으로 돌아간다', async () => {
    server.use(
      http.post(url('/api/v1/auth/oauth2/token'), () => HttpResponse.json(tokenResponse(1))),
      http.get(url('/api/v1/users/me'), () => errorResponse(500, 'INTERNAL_ERROR')),
      http.post(url('/api/v1/auth/logout'), () => new HttpResponse(null, { status: 204 })),
    )
    const router = renderAt('/oauth2/callback?code=me-fail-code')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(getRefreshToken()).toBeNull()
  })
})

describe('/oauth2/callback?linkToken= (Google 계정 연결 비밀번호 확인)', () => {
  async function submitPassword(password = 'password1!') {
    await userEvent.type(await screen.findByLabelText('기존 계정 비밀번호'), password)
    await userEvent.click(screen.getByRole('button', { name: '연결하고 로그인' }))
  }

  it('비밀번호 확인 화면을 보여주고, 성공하면 토큰을 저장해 /setup으로 이동한다', async () => {
    let body: unknown
    server.use(
      http.post(url('/api/v1/auth/oauth2/link'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(tokenResponse(2))
      }),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
    )
    const router = renderAt('/oauth2/callback?linkToken=link-abc')
    expect(await screen.findByRole('heading', { name: 'Google 계정 연결' })).toBeInTheDocument()
    expect(screen.getByText(/이미 이 이메일로 가입한 계정이 있습니다/)).toBeInTheDocument()
    await submitPassword()
    await waitFor(() => expect(router.state.location.pathname).toBe('/setup'))
    expect(body).toEqual({ linkToken: 'link-abc', password: 'password1!', rememberMe: false })
    expect(getRefreshToken()).toBe('refresh-2')
    expect(window.sessionStorage.getItem(REFRESH_TOKEN_KEY)).toBe('refresh-2')
  })

  it('Google 로그인 전에 고른 로그인 상태 유지를 연결 확인에 보내고, 쓰고 나면 지운다', async () => {
    let body: unknown
    server.use(
      http.post(url('/api/v1/auth/oauth2/link'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(tokenResponse(2))
      }),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
    )
    savePostLoginRedirect('/history', true)
    const router = renderAt('/oauth2/callback?linkToken=link-remember')
    await submitPassword()
    await waitFor(() => expect(router.state.location.pathname).toBe('/history'))
    expect(body).toEqual({ linkToken: 'link-remember', password: 'password1!', rememberMe: true })
    expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('refresh-2')
    expect(window.sessionStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull()
    expect(oauthRememberMe()).toBe(false)
  })

  it('비밀번호가 틀리면(INVALID_CREDENTIALS) 같은 화면에서 다시 입력받는다', async () => {
    let calls = 0
    server.use(
      http.post(url('/api/v1/auth/oauth2/link'), () => {
        calls++
        return calls === 1 ? errorResponse(401, 'INVALID_CREDENTIALS') : HttpResponse.json(tokenResponse(3))
      }),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
    )
    const router = renderAt('/oauth2/callback?linkToken=link-retry')
    await submitPassword('wrong-password')
    expect(await screen.findByText('비밀번호가 올바르지 않습니다. 다시 입력해 주세요.')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/oauth2/callback')
    const input = screen.getByLabelText('기존 계정 비밀번호')
    await userEvent.clear(input)
    await submitPassword()
    await waitFor(() => expect(router.state.location.pathname).toBe('/setup'))
    expect(calls).toBe(2)
  })

  it('ACCOUNT_LOCKED이면 잠금 안내를 보여준다', async () => {
    server.use(http.post(url('/api/v1/auth/oauth2/link'), () => errorResponse(423, 'ACCOUNT_LOCKED')))
    renderAt('/oauth2/callback?linkToken=link-locked')
    await submitPassword()
    expect(await screen.findByText('계정이 잠겼습니다')).toBeInTheDocument()
    expect(screen.getByText(/30분 동안 잠겼습니다/)).toBeInTheDocument()
  })

  it.each([
    ['INVALID_OAUTH2_LINK_TOKEN', 401, 'Google 계정 연결 시간이 지났습니다. Google로 다시 로그인해 주세요.'],
    ['DUPLICATE_EMAIL', 409, /이미 다른 Google 계정이 연결되어 있습니다/],
  ] as const)('%s이면 로그인 화면으로 돌아가 안내한다', async (code, status, text) => {
    server.use(http.post(url('/api/v1/auth/oauth2/link'), () => errorResponse(status, code)))
    const router = renderAt(`/oauth2/callback?linkToken=link-${code}`)
    await submitPassword()
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe(`?error=${code}`)
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(getRefreshToken()).toBeNull()
  })

  it('취소하면 로그인 화면으로 돌아간다', async () => {
    const router = renderAt('/oauth2/callback?linkToken=link-cancel')
    await userEvent.click(await screen.findByRole('button', { name: '취소' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('')
  })
})
