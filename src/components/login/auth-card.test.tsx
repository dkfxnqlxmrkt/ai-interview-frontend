import { vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { getRefreshToken } from '@/auth/token-store'
import { routes } from '@/routes'
import { errorResponse, http, HttpResponse, meResponse, server, tokenResponse, url } from '@/test/server'

function renderLogin(entry: string | { pathname: string; state?: unknown } = '/login') {
  const router = createMemoryRouter(routes, { initialEntries: [entry] })
  render(<RouterProvider router={router} />)
  return router
}

async function submitLogin(loginId = 'tester', password = 'wrong-password') {
  await userEvent.type(await screen.findByLabelText('아이디'), loginId)
  await userEvent.type(screen.getByLabelText('비밀번호'), password)
  await userEvent.click(screen.getByRole('button', { name: '로그인' }))
}

describe('로그인 폼', () => {
  it('성공하면 토큰을 저장하고 /setup으로 이동한다', async () => {
    let body: unknown
    server.use(
      http.post(url('/api/v1/auth/login'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(tokenResponse(1))
      }),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
    )
    const router = renderLogin()
    await submitLogin('tester', 'password1!')
    await waitFor(() => expect(router.state.location.pathname).toBe('/setup'))
    expect(body).toEqual({ loginId: 'tester', password: 'password1!' })
    expect(getRefreshToken()).toBe('refresh-1')
  })

  it('보호 라우트에서 넘어온 로그인은 원래 가려던 화면으로 돌아간다', async () => {
    server.use(
      http.post(url('/api/v1/auth/login'), () => HttpResponse.json(tokenResponse(1))),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
    )
    const router = renderLogin('/history')
    await submitLogin('tester', 'password1!')
    await waitFor(() => expect(router.state.location.pathname).toBe('/history'))
  })

  it('INVALID_CREDENTIALS이면 아이디·비밀번호 오류 문구를 보여주고 로그인 상태가 아니다', async () => {
    server.use(http.post(url('/api/v1/auth/login'), () => errorResponse(401, 'INVALID_CREDENTIALS')))
    const router = renderLogin()
    await submitLogin()
    expect(await screen.findByText('아이디 또는 비밀번호가 올바르지 않습니다.')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(getRefreshToken()).toBeNull()
  })

  it('ACCOUNT_LOCKED이면 잠금 안내를 보여준다', async () => {
    server.use(http.post(url('/api/v1/auth/login'), () => errorResponse(423, 'ACCOUNT_LOCKED')))
    renderLogin()
    await submitLogin()
    expect(await screen.findByText('계정이 잠겼습니다')).toBeInTheDocument()
    expect(screen.getByText(/30분 동안 잠겼습니다/)).toBeInTheDocument()
  })

  it('INVALID_INPUT의 fieldErrors를 해당 필드에 표시한다', async () => {
    server.use(
      http.post(url('/api/v1/auth/login'), () =>
        errorResponse(400, 'INVALID_INPUT', '입력값이 올바르지 않습니다.', [
          { field: 'loginId', message: '아이디는 4자 이상이어야 합니다.' },
          { field: 'password', message: '비밀번호는 8자 이상이어야 합니다.' },
        ]),
      ),
    )
    renderLogin()
    await submitLogin('ab', 'pw')
    const loginId = await screen.findByLabelText('아이디')
    expect(await screen.findByText('아이디는 4자 이상이어야 합니다.')).toBeInTheDocument()
    expect(screen.getByText('비밀번호는 8자 이상이어야 합니다.')).toBeInTheDocument()
    expect(loginId).toHaveAccessibleDescription(/아이디는 4자 이상/)
  })

  it('503 등 그 외 오류는 문의 코드와 함께 일반 안내를 보여준다', async () => {
    server.use(http.post(url('/api/v1/auth/login'), () => errorResponse(500, 'INTERNAL_ERROR', '서버 오류입니다.')))
    renderLogin()
    await submitLogin()
    expect(await screen.findByText('요청을 처리하지 못했습니다')).toBeInTheDocument()
    expect(screen.getByText('서버 오류입니다.')).toBeInTheDocument()
    expect(screen.getByText(/문의 코드: trace-from-server/)).toBeInTheDocument()
  })

  it('회원가입 중복 아이디(DUPLICATE_LOGIN_ID)는 아이디 필드에 표시한다', async () => {
    server.use(
      http.post(url('/api/v1/auth/signup'), () =>
        errorResponse(409, 'DUPLICATE_LOGIN_ID', '이미 사용 중인 아이디입니다.'),
      ),
    )
    renderLogin()
    await userEvent.click(await screen.findByRole('tab', { name: '회원가입' }))
    await userEvent.type(screen.getByLabelText('이름'), '홍길동')
    await userEvent.type(screen.getByLabelText('아이디'), 'tester')
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.type(screen.getByLabelText('비밀번호'), 'password1!')
    await userEvent.click(screen.getByRole('button', { name: '회원가입' }))
    expect(await screen.findByText('이미 사용 중인 아이디입니다.')).toBeInTheDocument()
  })

  it('회원가입 INVALID_INPUT의 fieldErrors[].message를 해당 필드에 표시한다', async () => {
    server.use(
      http.post(url('/api/v1/auth/signup'), () =>
        errorResponse(400, 'INVALID_INPUT', '요청 값이 올바르지 않습니다.', [
          { field: 'email', message: '올바른 형식의 이메일 주소여야 합니다' },
          { field: 'name', message: '이름은 100자 이하여야 합니다' },
        ]),
      ),
    )
    renderLogin()
    await userEvent.click(await screen.findByRole('tab', { name: '회원가입' }))
    await userEvent.type(screen.getByLabelText('이름'), '홍길동')
    await userEvent.type(screen.getByLabelText('아이디'), 'tester')
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.type(screen.getByLabelText('비밀번호'), 'password1!')
    await userEvent.click(screen.getByRole('button', { name: '회원가입' }))
    expect(await screen.findByText('올바른 형식의 이메일 주소여야 합니다')).toBeInTheDocument()
    expect(screen.getByLabelText('이메일')).toHaveAccessibleDescription(/올바른 형식의 이메일/)
    expect(screen.getByLabelText('이름')).toHaveAccessibleDescription(/이름은 100자 이하/)
  })

  it('가입 후 자동 로그인이 실패하면 로그인 탭으로 전환하고 아이디를 채운다', async () => {
    server.use(
      http.post(url('/api/v1/auth/signup'), () => HttpResponse.json({ userId: 7 }, { status: 201 })),
      http.post(url('/api/v1/auth/login'), () => errorResponse(500, 'INTERNAL_ERROR', '서버 오류입니다.')),
    )
    const router = renderLogin()
    await userEvent.click(await screen.findByRole('tab', { name: '회원가입' }))
    await userEvent.type(screen.getByLabelText('이름'), '홍길동')
    await userEvent.type(screen.getByLabelText('아이디'), 'new_user')
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.type(screen.getByLabelText('비밀번호'), 'password1!')
    await userEvent.click(screen.getByRole('button', { name: '회원가입' }))

    const notice = await screen.findByRole('status')
    expect(notice).toHaveTextContent('가입은 완료되었습니다. 로그인해 주세요.')
    expect(screen.getByRole('tab', { name: '로그인' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('아이디')).toHaveValue('new_user')
    await waitFor(() => expect(screen.getByLabelText('비밀번호')).toHaveFocus())
    // 가입 실패 안내(에러 Alert)는 띄우지 않는다
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText('요청을 처리하지 못했습니다')).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('가입 폼 입력 제한을 backend 검증과 맞춘다', async () => {
    renderLogin()
    await userEvent.click(await screen.findByRole('tab', { name: '회원가입' }))
    const loginId = screen.getByLabelText('아이디')
    const password = screen.getByLabelText('비밀번호')
    expect(loginId).toHaveAttribute('placeholder', '영문, 숫자, _ 4~50자')
    expect(loginId).toHaveAttribute('maxLength', '50')
    expect(password).toHaveAttribute('placeholder', '8~64자')
    expect(password).toHaveAttribute('minLength', '8')
    expect(password).toHaveAttribute('maxLength', '64')
  })

  it('Google 로그인 버튼은 OAuth 시작 주소로 이동한다', async () => {
    const assign = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, assign } })
    try {
      renderLogin()
      await userEvent.click(await screen.findByRole('button', { name: 'Google로 계속하기' }))
      expect(assign).toHaveBeenCalledWith('http://localhost:8080/oauth2/authorization/google')
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
    }
  })
})
