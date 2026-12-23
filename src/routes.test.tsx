import { render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { routes } from '@/routes'
import {
  errorResponse,
  http,
  HttpResponse,
  meResponse,
  server,
  sessionDetail,
  signInAsUser,
  tokenResponse,
  url,
} from '@/test/server'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

describe('라우트 (미인증)', () => {
  it('루트 경로는 로그인 화면으로 이동한다', async () => {
    const router = renderAt('/')
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('없는 경로는 로그인 화면으로 이동한다', async () => {
    const router = renderAt('/no-such-page')
    await screen.findByRole('heading', { level: 1 })
    expect(router.state.location.pathname).toBe('/login')
  })

  it('/login은 공개 라우트로 제목을 설정한다', async () => {
    renderAt('/login')
    await screen.findByRole('heading', { level: 1 })
    expect(document.title).toBe('로그인 | ai-interview')
  })

  it('/oauth2/callback은 공개 라우트다 (로그인 없이도 코드 없음 처리까지 진행)', async () => {
    const router = renderAt('/oauth2/callback')
    await waitFor(() => expect(router.state.location.search).toBe('?error=OAUTH2_LOGIN_FAILED'))
  })

  it.each(['/setup', '/interview/1', '/report/1?status=FAILED', '/history', '/account'])(
    '보호 라우트 %s는 인증이 없으면 /login으로 보낸다',
    async (path) => {
      const router = renderAt(path)
      await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
      expect(router.state.location.state).toMatchObject({ from: { pathname: path.split('?')[0] } })
    },
  )
})

describe('라우트 (인증됨)', () => {
  beforeEach(() => {
    server.use(
      http.get(url('/api/v1/interviews/sessions'), () =>
        HttpResponse.json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }),
      ),
      http.get(url('/api/v1/interviews/sessions/1'), () =>
        HttpResponse.json(sessionDetail({ sessionId: 1, status: 'FAILED' })),
      ),
    )
  })

  it.each([
    ['/setup', '면접 설정 및 장비 점검 | ai-interview'],
    ['/interview/1', '모의 면접 진행 중 | ai-interview'],
    ['/history', '내 면접 이력 | ai-interview'],
    ['/account', '계정 설정 | ai-interview'],
    ['/report/1?status=FAILED', '면접 결과 리포트 | ai-interview'],
  ])('%s 화면을 렌더링하고 문서 제목을 설정한다', async (path, title) => {
    signInAsUser()
    const router = renderAt(path)
    await waitFor(() => expect(document.title).toBe(title))
    expect(router.state.location.pathname).toBe(path.split('?')[0])
  })

  it('다른 탭에서 다른 계정으로 로그인하면 같은 경로의 화면을 다시 마운트해 그 계정 데이터로 다시 불러온다', async () => {
    signInAsUser()
    // 다시 마운트·재구독으로 열린 SSE 스트림이 끊기면 undici가 테스트 밖에서 단언 오류를 낸다. 이 테스트는 SSE를 보지 않는다
    server.use(http.get(url('/api/v1/notifications/subscribe'), () => HttpResponse.error()))
    const listRequests: string[] = []
    server.events.on('request:start', ({ request }) => {
      if (new URL(request.url).pathname === '/api/v1/interviews/sessions')
        listRequests.push(request.headers.get('Authorization') ?? '')
    })
    const router = renderAt('/history')
    await waitFor(() => expect(listRequests).toEqual(['Bearer access-1']))

    server.use(
      http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(tokenResponse(2))),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json({ ...meResponse, userId: 2, name: '김철수' })),
    )
    const otherTab = new BroadcastChannel('ai-interview.auth')
    otherTab.postMessage({ type: 'login' })
    otherTab.close()
    await waitFor(() => expect(listRequests).toEqual(['Bearer access-1', 'Bearer access-2']))
    expect(router.state.location.pathname).toBe('/history')
    server.events.removeAllListeners()
  })

  it('인증 상태에서 /login에 가면 /setup으로 보낸다', async () => {
    signInAsUser()
    const router = renderAt('/login')
    await waitFor(() => expect(router.state.location.pathname).toBe('/setup'))
  })

  it('/interview/abc처럼 숫자가 아닌 sessionId는 /setup으로 보낸다', async () => {
    signInAsUser()
    const router = renderAt('/interview/abc')
    await waitFor(() => expect(router.state.location.pathname).toBe('/setup'))
  })

  it('복구 중에는 로딩 표시를 보여주고 보호 화면을 바로 보여주지 않는다', async () => {
    signInAsUser()
    // 화면 모듈(lazy) 로딩이 먼저 끝나도 복구 중 상태를 볼 수 있게 토큰 갱신 응답을 잡아 둔다
    let releaseRefresh!: () => void
    const refreshHeld = new Promise<void>((resolve) => (releaseRefresh = resolve))
    server.use(
      http.post(url('/api/v1/auth/refresh'), async () => {
        await refreshHeld
        return HttpResponse.json(tokenResponse(1))
      }),
    )
    renderAt('/history')
    expect(await screen.findByText('로그인 상태를 확인하는 중...')).toBeInTheDocument()
    expect(document.title).not.toBe('내 면접 이력 | ai-interview')
    releaseRefresh()
    await waitFor(() => expect(document.title).toBe('내 면접 이력 | ai-interview'))
  })

  it('Refresh Token이 거부되면 로그인 화면으로 보낸다', async () => {
    server.use(http.post(url('/api/v1/auth/refresh'), () => errorResponse(401, 'INVALID_TOKEN')))
    const router = renderAt('/history')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
  })
})
