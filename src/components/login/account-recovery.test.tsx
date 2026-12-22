import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { LoginIdRecoveryResponse } from '@/api/types'
import { routes } from '@/routes'
import { errorBody, errorResponse, http, HttpResponse, server, url } from '@/test/server'

const noContent = () => new HttpResponse(null, { status: 204 })

function renderLogin() {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/login'] })} />)
}

/** 요청 본문을 경로별로 모은다 */
function record(bodies: Record<string, unknown>, path: string, respond: () => Response = noContent) {
  return http.post(url(path), async ({ request }) => {
    bodies[path] = await request.json()
    return respond()
  })
}

async function sendAndConfirm(email = 'user@example.com', code = '123456') {
  await userEvent.type(screen.getByLabelText('이메일'), email)
  await userEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }))
  await userEvent.type(await screen.findByLabelText('인증 코드'), code)
  await userEvent.click(screen.getByRole('button', { name: '확인' }))
}

describe('아이디 찾기', () => {
  function serveFindId(result: LoginIdRecoveryResponse, bodies: Record<string, unknown> = {}) {
    server.use(
      record(bodies, '/api/v1/auth/login-id-recovery'),
      record(bodies, '/api/v1/auth/login-id-recovery/confirm', () => HttpResponse.json(result)),
    )
    return bodies
  }

  it('코드를 확인하면 아이디를 보여주고, 로그인하기로 아이디를 채운 로그인 탭에 간다', async () => {
    const bodies = serveFindId({ loginId: 'hong123', oauthProviders: [] })
    renderLogin()
    await userEvent.click(await screen.findByRole('button', { name: '아이디 찾기' }))
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }))
    // 가입 여부를 단정하지 않는 안내
    expect(await screen.findByText(/가입된 이메일이면 인증 코드를 보냈습니다/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('인증 코드'), '123456')
    await userEvent.click(screen.getByRole('button', { name: '확인' }))

    expect(await screen.findByText('hong123')).toBeInTheDocument()
    expect(bodies).toEqual({
      '/api/v1/auth/login-id-recovery': { email: 'user@example.com' },
      '/api/v1/auth/login-id-recovery/confirm': { email: 'user@example.com', code: '123456' },
    })
    await userEvent.click(screen.getByRole('button', { name: '로그인하기' }))
    expect(await screen.findByLabelText('아이디')).toHaveValue('hong123')
  })

  it('Google로만 가입한 계정(loginId null)이면 Google 로그인을 안내한다', async () => {
    serveFindId({ loginId: null, oauthProviders: ['GOOGLE'] })
    renderLogin()
    await userEvent.click(await screen.findByRole('button', { name: '아이디 찾기' }))
    await sendAndConfirm()
    expect(await screen.findByText('Google로 가입한 계정입니다. Google로 로그인하세요.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Google로 계속하기' })).toBeInTheDocument()
  })

  it('틀린 코드(INVALID_VERIFICATION_CODE)는 입력란 아래에 보여준다', async () => {
    server.use(
      http.post(url('/api/v1/auth/login-id-recovery'), noContent),
      http.post(url('/api/v1/auth/login-id-recovery/confirm'), () =>
        errorResponse(400, 'INVALID_VERIFICATION_CODE', '코드가 틀렸습니다'),
      ),
    )
    renderLogin()
    await userEvent.click(await screen.findByRole('button', { name: '아이디 찾기' }))
    await sendAndConfirm()
    expect(await screen.findByText('인증 코드가 올바르지 않습니다. 다시 확인해 주세요.')).toBeInTheDocument()
  })

  it('찾은 아이디로 비밀번호 찾기에 넘어가면 아이디를 채운다', async () => {
    serveFindId({ loginId: 'hong123', oauthProviders: [] })
    renderLogin()
    await userEvent.click(await screen.findByRole('button', { name: '아이디 찾기' }))
    await sendAndConfirm()
    await userEvent.click(await screen.findByRole('button', { name: '비밀번호 찾기' }))
    expect(await screen.findByText('아이디와 가입 이메일로 인증한 뒤 새 비밀번호를 정하세요.')).toBeInTheDocument()
    expect(screen.getByLabelText('아이디')).toHaveValue('hong123')
  })
})

describe('비밀번호 찾기', () => {
  async function openReset() {
    renderLogin()
    await userEvent.click(await screen.findByRole('button', { name: '비밀번호 찾기' }))
  }

  it('아이디·이메일로 코드를 받고, 확인한 코드와 새 비밀번호로 재설정한 뒤 로그인 탭으로 간다', async () => {
    const bodies: Record<string, unknown> = {}
    server.use(
      record(bodies, '/api/v1/auth/password-reset'),
      record(bodies, '/api/v1/auth/password-reset/confirm'),
      record(bodies, '/api/v1/auth/password-reset/complete'),
    )
    await openReset()
    const send = screen.getByRole('button', { name: '인증 코드 받기' })
    // 아이디를 입력해야 코드를 받을 수 있다
    expect(send).toBeDisabled()
    await userEvent.type(screen.getByLabelText('아이디'), 'hong123')
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.click(send)
    expect(await screen.findByText(/아이디와 이메일이 맞으면 인증 코드를 보냈습니다/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('인증 코드'), '123456')
    await userEvent.click(screen.getByRole('button', { name: '확인' }))

    await userEvent.type(await screen.findByLabelText('새 비밀번호'), 'newpass12')
    await userEvent.type(screen.getByLabelText('새 비밀번호 확인'), 'newpass12')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))

    expect(await screen.findByText(/비밀번호를 바꿨습니다. 다른 기기에서도 로그아웃됩니다/)).toBeInTheDocument()
    expect(screen.getByLabelText('아이디')).toHaveValue('hong123')
    expect(bodies).toEqual({
      '/api/v1/auth/password-reset': { loginId: 'hong123', email: 'user@example.com' },
      '/api/v1/auth/password-reset/confirm': { email: 'user@example.com', code: '123456' },
      '/api/v1/auth/password-reset/complete': { email: 'user@example.com', code: '123456', newPassword: 'newpass12' },
    })
  })

  it('1분 안에 다시 요청(429)해도 코드를 보냈다고 단정하지 않는다', async () => {
    server.use(
      http.post(url('/api/v1/auth/password-reset'), () =>
        HttpResponse.json(errorBody(429, 'EMAIL_VERIFICATION_TOO_FREQUENT', '잠시 후'), {
          status: 429,
          headers: { 'Retry-After': '30' },
        }),
      ),
    )
    await openReset()
    await userEvent.type(screen.getByLabelText('아이디'), 'hong123')
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }))
    expect(await screen.findByText(/아이디와 이메일이 맞으면 인증 코드를 보냈습니다/)).toBeInTheDocument()
    expect(screen.queryByText(/이미 보낸 인증 코드가 있습니다/)).not.toBeInTheDocument()
  })

  it('코드를 요청한 뒤 아이디를 고쳐도 요청한 아이디로 로그인 탭을 채운다', async () => {
    server.use(
      http.post(url('/api/v1/auth/password-reset'), noContent),
      http.post(url('/api/v1/auth/password-reset/confirm'), noContent),
      http.post(url('/api/v1/auth/password-reset/complete'), noContent),
    )
    await openReset()
    const loginId = screen.getByLabelText('아이디')
    await userEvent.type(loginId, 'hong123')
    await userEvent.type(screen.getByLabelText('이메일'), 'user@example.com')
    await userEvent.click(screen.getByRole('button', { name: '인증 코드 받기' }))
    await userEvent.clear(loginId)
    await userEvent.type(loginId, 'kim99')
    await userEvent.type(await screen.findByLabelText('인증 코드'), '123456')
    await userEvent.click(screen.getByRole('button', { name: '확인' }))
    await userEvent.type(await screen.findByLabelText('새 비밀번호'), 'newpass12')
    await userEvent.type(screen.getByLabelText('새 비밀번호 확인'), 'newpass12')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    await screen.findByText(/비밀번호를 바꿨습니다/)
    expect(screen.getByLabelText('아이디')).toHaveValue('hong123')
  })

  it('새 비밀번호 확인이 다르면 보내지 않는다', async () => {
    let completed = false
    server.use(
      http.post(url('/api/v1/auth/password-reset'), noContent),
      http.post(url('/api/v1/auth/password-reset/confirm'), noContent),
      http.post(url('/api/v1/auth/password-reset/complete'), () => {
        completed = true
        return noContent()
      }),
    )
    await openReset()
    await userEvent.type(screen.getByLabelText('아이디'), 'hong123')
    await sendAndConfirm()
    await userEvent.type(await screen.findByLabelText('새 비밀번호'), 'newpass12')
    await userEvent.type(screen.getByLabelText('새 비밀번호 확인'), 'newpass13')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    expect(await screen.findByText('새 비밀번호가 일치하지 않습니다.')).toBeInTheDocument()
    expect(completed).toBe(false)
  })

  it('확인 후 30분이 지나 VERIFICATION_CODE_EXPIRED이면 코드를 다시 받게 한다', async () => {
    server.use(
      http.post(url('/api/v1/auth/password-reset'), noContent),
      http.post(url('/api/v1/auth/password-reset/confirm'), noContent),
      http.post(url('/api/v1/auth/password-reset/complete'), () =>
        errorResponse(400, 'VERIFICATION_CODE_EXPIRED', '만료'),
      ),
    )
    await openReset()
    await userEvent.type(screen.getByLabelText('아이디'), 'hong123')
    await sendAndConfirm()
    await userEvent.type(await screen.findByLabelText('새 비밀번호'), 'newpass12')
    await userEvent.type(screen.getByLabelText('새 비밀번호 확인'), 'newpass12')
    await userEvent.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    expect(await screen.findByText('인증 후 30분이 지났습니다. 인증 코드를 다시 받아 주세요.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByLabelText('새 비밀번호')).not.toBeInTheDocument())
    expect(screen.getByLabelText('인증 코드')).toBeInTheDocument()
  })
})
