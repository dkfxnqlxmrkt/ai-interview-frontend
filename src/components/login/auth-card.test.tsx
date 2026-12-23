import { afterEach, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { getAccessToken } from '@/auth/token-store'
import { oauthRememberMe } from '@/components/login/login-redirect'
import { routes } from '@/routes'
import { errorBody, errorResponse, http, HttpResponse, meResponse, server, tokenResponse, url } from '@/test/server'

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

const noContent = () => new HttpResponse(null, { status: 204 })

/** 이메일 인증 코드 요청·확인을 성공시키고 화면에서 인증을 마친다. 보낸 요청 본문을 돌려준다 */
async function verifyEmail(email = 'user@example.com', code = '123456') {
  const bodies: unknown[] = []
  server.use(
    http.post(url('/api/v1/auth/email-verifications'), async ({ request }) => {
      bodies.push(await request.json())
      return noContent()
    }),
    http.post(url('/api/v1/auth/email-verifications/confirm'), async ({ request }) => {
      bodies.push(await request.json())
      return noContent()
    }),
  )
  await userEvent.type(screen.getByLabelText('이메일'), email)
  await userEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }))
  await userEvent.type(await screen.findByLabelText('인증 코드'), code)
  await userEvent.click(screen.getByRole('button', { name: '확인' }))
  expect(await screen.findByText('인증 완료')).toBeInTheDocument()
  return bodies
}

async function openSignup() {
  await userEvent.click(await screen.findByRole('tab', { name: '회원가입' }))
}

async function fillSignup(loginId = 'tester') {
  await userEvent.type(screen.getByLabelText('이름'), '홍길동')
  await userEvent.type(screen.getByLabelText('아이디'), loginId)
  await userEvent.type(screen.getByLabelText('비밀번호'), 'password1!')
  await userEvent.type(screen.getByLabelText('비밀번호 확인'), 'password1!')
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
    expect(body).toEqual({ loginId: 'tester', password: 'password1!', rememberMe: false })
    expect(getAccessToken()).toBe('access-1')
  })

  it('로그인 상태 유지를 체크하면 rememberMe: true로 보내고 localStorage에 저장한다', async () => {
    let body: unknown
    server.use(
      http.post(url('/api/v1/auth/login'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(tokenResponse(1))
      }),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
    )
    const router = renderLogin()
    const checkbox = await screen.findByRole('checkbox', { name: '로그인 상태 유지' })
    expect(checkbox).not.toBeChecked()
    await userEvent.click(checkbox)
    await submitLogin('tester', 'password1!')
    await waitFor(() => expect(router.state.location.pathname).toBe('/setup'))
    expect(body).toEqual({ loginId: 'tester', password: 'password1!', rememberMe: true })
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
    expect(getAccessToken()).toBeNull()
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
    await openSignup()
    await fillSignup()
    await verifyEmail()
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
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
    await openSignup()
    await fillSignup()
    await verifyEmail()
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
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
    await openSignup()
    await fillSignup('new_user')
    await verifyEmail()
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))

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

  it('비밀번호는 숨긴 채로 시작하고, 버튼으로 보이거나 숨겨도 폼을 제출하지 않는다', async () => {
    let requests = 0
    server.use(
      http.post(url('/api/v1/auth/login'), () => {
        requests++
        return errorResponse(401, 'INVALID_CREDENTIALS')
      }),
    )
    renderLogin()
    await userEvent.type(await screen.findByLabelText('아이디'), 'tester')
    const password = screen.getByLabelText('비밀번호')
    await userEvent.type(password, 'password1!')
    expect(password).toHaveAttribute('type', 'password')

    // 키보드: 입력란 다음 Tab이 보이기 버튼이다
    await userEvent.tab()
    expect(screen.getByRole('button', { name: '비밀번호 보이기' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(password).toHaveAttribute('type', 'text')
    expect(password).toHaveValue('password1!')

    await userEvent.click(screen.getByRole('button', { name: '비밀번호 숨기기' }))
    expect(password).toHaveAttribute('type', 'password')
    expect(requests).toBe(0)
  })

  it('가입 비밀번호 확인이 다르면 입력란 아래에 안내하고 가입 버튼을 끈다', async () => {
    renderLogin()
    await openSignup()
    await fillSignup()
    await verifyEmail()
    const signupButton = screen.getByRole('button', { name: '가입하기' })
    expect(signupButton).toBeEnabled()

    const confirm = screen.getByLabelText('비밀번호 확인')
    await userEvent.type(confirm, 'x')
    expect(confirm).toHaveAccessibleDescription('비밀번호가 일치하지 않습니다.')
    expect(signupButton).toBeDisabled()

    // 비밀번호 쪽을 고쳐 같아져도 풀린다
    await userEvent.type(screen.getByLabelText('비밀번호'), 'x')
    expect(screen.queryByText('비밀번호가 일치하지 않습니다.')).not.toBeInTheDocument()
    expect(signupButton).toBeEnabled()
  })

  it('가입 비밀번호 확인이 비어 있으면 가입 요청을 보내지 않는다', async () => {
    let requests = 0
    server.use(
      http.post(url('/api/v1/auth/signup'), () => {
        requests++
        return HttpResponse.json({ userId: 7 }, { status: 201 })
      }),
    )
    renderLogin()
    await openSignup()
    await fillSignup()
    await verifyEmail()
    await userEvent.clear(screen.getByLabelText('비밀번호 확인'))
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
    expect(screen.getByLabelText('비밀번호 확인')).toBeInvalid()
    expect(requests).toBe(0)
  })

  it('회원가입 탭에서도 로그인 상태 유지 선택과 Google 로그인을 쓸 수 있다', async () => {
    renderLogin()
    await userEvent.click(await screen.findByRole('checkbox', { name: '로그인 상태 유지' }))
    await openSignup()
    expect(screen.getByRole('checkbox', { name: '로그인 상태 유지' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Google로 계속하기' })).toBeEnabled()
  })

  it('Google 로그인 버튼은 OAuth 시작 주소로 이동한다', async () => {
    const assign = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, assign } })
    try {
      renderLogin()
      await userEvent.click(await screen.findByRole('button', { name: 'Google로 계속하기' }))
      expect(assign).toHaveBeenCalledWith('http://localhost:8080/oauth2/authorization/google')
      expect(oauthRememberMe()).toBe(false)
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
    }
  })

  it('Google 로그인 전에 로그인 상태 유지 선택을 보관한다', async () => {
    const assign = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, assign } })
    try {
      renderLogin()
      await userEvent.click(await screen.findByRole('checkbox', { name: '로그인 상태 유지' }))
      await userEvent.click(screen.getByRole('button', { name: 'Google로 계속하기' }))
      expect(assign).toHaveBeenCalled()
      expect(oauthRememberMe()).toBe(true)
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
    }
  })
})

describe('회원가입 이메일 인증', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('인증을 마치기 전에는 가입 버튼이 꺼져 있고, 인증한 이메일로 가입한다', async () => {
    let signupBody: unknown
    server.use(
      http.post(url('/api/v1/auth/signup'), async ({ request }) => {
        signupBody = await request.json()
        return HttpResponse.json({ userId: 7 }, { status: 201 })
      }),
      http.post(url('/api/v1/auth/login'), () => HttpResponse.json(tokenResponse(1))),
      http.get(url('/api/v1/users/me'), () => HttpResponse.json(meResponse)),
    )
    const router = renderLogin()
    await openSignup()
    await fillSignup()
    expect(screen.getByRole('button', { name: '가입하기' })).toBeDisabled()
    expect(screen.getByText('이메일 인증을 마치면 가입할 수 있어요.')).toBeInTheDocument()

    const bodies = await verifyEmail('user@example.com', '654321')
    expect(bodies).toEqual([{ email: 'user@example.com' }, { email: 'user@example.com', code: '654321' }])
    expect(screen.queryByLabelText('인증 코드')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/setup'))
    expect(signupBody).toEqual({ name: '홍길동', loginId: 'tester', email: 'user@example.com', password: 'password1!' })
  })

  it('인증 후 이메일을 바꾸면 다시 인증해야 한다', async () => {
    renderLogin()
    await openSignup()
    await verifyEmail()
    await userEvent.type(screen.getByLabelText('이메일'), 'x')
    expect(screen.queryByText('인증 완료')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '인증 코드 받기' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '가입하기' })).toBeDisabled()
  })

  it('재발송은 60초 동안 막고 남은 초를 보여준다. 코드 남은 유효 시간도 보여준다', async () => {
    // vitest 가짜 타이머는 performance.now도 함께 움직인다
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    let requests = 0
    server.use(
      http.post(url('/api/v1/auth/email-verifications'), () => {
        requests++
        return noContent()
      }),
    )
    renderLogin()
    await user.click(await screen.findByRole('tab', { name: '회원가입' }))
    await user.type(screen.getByLabelText('이메일'), 'user@example.com')
    await user.click(screen.getByRole('button', { name: '인증 코드 받기' }))
    expect(await screen.findByRole('button', { name: '다시 받기 (60초)' })).toBeDisabled()
    expect(screen.getByText(/남은 시간 10:00/)).toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(58_000))
    expect(screen.getByRole('button', { name: /다시 받기 \(\d초\)/ })).toBeDisabled()
    await act(() => vi.advanceTimersByTimeAsync(2_000))
    const resend = screen.getByRole('button', { name: '다시 받기' })
    expect(resend).toBeEnabled()
    expect(screen.getByText(/남은 시간 9:0\d/)).toBeInTheDocument()

    await user.click(resend)
    expect(await screen.findByRole('button', { name: /다시 받기 \(\d+초\)/ })).toBeDisabled()
    expect(requests).toBe(2)

    // 10분이 지나면 확인을 막고 다시 받으라고 안내한다
    await act(() => vi.advanceTimersByTimeAsync(600_000))
    expect(screen.getByText('인증 코드가 만료되었습니다. 코드를 다시 받아 주세요.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '확인' })).toBeDisabled()
  })

  it('이미 가입된 이메일(DUPLICATE_EMAIL)이면 로그인 탭으로 안내한다', async () => {
    server.use(
      http.post(url('/api/v1/auth/email-verifications'), () =>
        errorResponse(409, 'DUPLICATE_EMAIL', '이미 사용 중인 이메일입니다.'),
      ),
    )
    renderLogin()
    await openSignup()
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }))
    expect(await screen.findByText(/이미 가입된 이메일입니다/)).toBeInTheDocument()
    expect(screen.getByLabelText('이메일')).toHaveAccessibleDescription(/이미 가입된 이메일/)
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))
    expect(screen.getByRole('tab', { name: '로그인' })).toHaveAttribute('aria-selected', 'true')
  })

  it.each([
    [503, 'EMAIL_SEND_FAILED', '인증 메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.'],
    [400, 'INVALID_INPUT', '요청 값이 올바르지 않습니다.'],
  ] as const)('코드 요청 %s %s는 이메일 아래에 안내하고 다시 요청할 수 있다', async (status, code, text) => {
    server.use(
      http.post(url('/api/v1/auth/email-verifications'), () =>
        errorResponse(status, code, '요청 값이 올바르지 않습니다.'),
      ),
    )
    renderLogin()
    await openSignup()
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }))
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.queryByLabelText('인증 코드')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '인증 코드 받기' })).toBeEnabled()
  })

  it('1분 안에 다시 요청(EMAIL_VERIFICATION_TOO_FREQUENT)하면 받은 코드를 입력하게 하고 재발송을 막는다', async () => {
    server.use(
      http.post(url('/api/v1/auth/email-verifications'), () =>
        errorResponse(429, 'EMAIL_VERIFICATION_TOO_FREQUENT', '잠시 후 다시 요청해 주세요.'),
      ),
    )
    renderLogin()
    await openSignup()
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }))
    expect(await screen.findByLabelText('인증 코드')).toBeInTheDocument()
    expect(screen.getByText(/이미 보낸 인증 코드가 있습니다/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /다시 받기 \(\d+초\)/ })).toBeDisabled()
  })

  it('429의 Retry-After(남은 초)로 재발송 대기와 코드 유효 시간을 맞춘다', async () => {
    server.use(
      http.post(url('/api/v1/auth/email-verifications'), () =>
        HttpResponse.json(errorBody(429, 'EMAIL_VERIFICATION_TOO_FREQUENT', '잠시 후 다시 요청해 주세요.'), {
          status: 429,
          headers: { 'Retry-After': '15' },
        }),
      ),
    )
    renderLogin()
    await openSignup()
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }))
    // 45초 전에 보낸 코드: 재발송까지 15초, 코드는 9분 15초 남음
    expect(await screen.findByRole('button', { name: '다시 받기 (15초)' })).toBeDisabled()
    expect(screen.getByText(/남은 시간 9:15/)).toBeInTheDocument()
  })

  it.each([
    [400, 'INVALID_VERIFICATION_CODE', '인증 코드가 올바르지 않습니다. 다시 확인해 주세요.'],
    [400, 'VERIFICATION_CODE_EXPIRED', '인증 코드가 만료되었습니다. 코드를 다시 받아 주세요.'],
    [429, 'VERIFICATION_ATTEMPTS_EXCEEDED', '인증 코드를 5회 틀렸습니다. 코드를 다시 받아 주세요.'],
  ] as const)('코드 확인 %s %s 안내', async (status, code, text) => {
    server.use(
      http.post(url('/api/v1/auth/email-verifications'), noContent),
      http.post(url('/api/v1/auth/email-verifications/confirm'), () => errorResponse(status, code)),
    )
    renderLogin()
    await openSignup()
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }))
    const codeInput = await screen.findByLabelText('인증 코드')
    await userEvent.type(codeInput, '111111')
    await userEvent.click(screen.getByRole('button', { name: '확인' }))
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(codeInput).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', { name: '가입하기' })).toBeDisabled()
  })

  it('코드는 숫자 6자리여야 확인할 수 있다', async () => {
    server.use(http.post(url('/api/v1/auth/email-verifications'), noContent))
    renderLogin()
    await openSignup()
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }))
    const codeInput = await screen.findByLabelText('인증 코드')
    await userEvent.type(codeInput, '12a34')
    expect(codeInput).toHaveValue('1234')
    expect(screen.getByRole('button', { name: '확인' })).toBeDisabled()
  })

  it('가입이 EMAIL_NOT_VERIFIED(인증 후 30분 지남)이면 다시 인증하게 한다', async () => {
    server.use(
      http.post(url('/api/v1/auth/signup'), () =>
        errorResponse(400, 'EMAIL_NOT_VERIFIED', '이메일 인증이 필요합니다.'),
      ),
    )
    renderLogin()
    await openSignup()
    await fillSignup()
    await verifyEmail()
    await userEvent.click(screen.getByRole('button', { name: '가입하기' }))
    expect(
      await screen.findByText('이메일 인증 후 30분이 지났습니다. 인증 코드를 다시 받아 주세요.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('인증 완료')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '가입하기' })).toBeDisabled()

    // 다시 인증하면 지난 오류 문구를 지운다
    await userEvent.type(screen.getByLabelText('인증 코드'), '123456')
    await userEvent.click(screen.getByRole('button', { name: '확인' }))
    expect(await screen.findByText('인증 완료')).toBeInTheDocument()
    expect(screen.queryByText(/30분이 지났습니다/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('이메일')).not.toHaveAttribute('aria-invalid')
  })

  it('코드 요청·확인 중에는 이메일을 바꿀 수 없다', async () => {
    let release = () => {}
    server.use(
      http.post(
        url('/api/v1/auth/email-verifications'),
        () => new Promise<Response>((resolve) => (release = () => resolve(noContent()))),
      ),
    )
    renderLogin()
    await openSignup()
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }))
    await waitFor(() => expect(screen.getByLabelText('이메일')).toBeDisabled())
    release()
    expect(await screen.findByLabelText('인증 코드')).toBeInTheDocument()
    expect(screen.getByLabelText('이메일')).toBeEnabled()
  })
})
