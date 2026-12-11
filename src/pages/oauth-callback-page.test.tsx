import { render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { routes } from '@/routes'
import { getRefreshToken } from '@/auth/token-store'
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
    expect(body).toEqual({ code: 'strict-code' })
    expect(router.state.location.search).toBe('')
    expect(getRefreshToken()).toBe('refresh-1')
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
    expect(screen.getByText(/이메일 인증이 필요합니다/)).toBeInTheDocument()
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
