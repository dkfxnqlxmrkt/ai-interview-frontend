import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAccessToken } from '@/auth/token-store'
import { routes } from '@/routes'
import { errorResponse, http, HttpResponse, meResponse, mockSse, server, signInAsUser, url } from '@/test/server'

const WITHDRAWAL_URL = url('/api/v1/users/me/withdrawal')

describe('마이페이지 회원 탈퇴', () => {
  beforeEach(() => {
    signInAsUser()
    server.use(
      http.get(url('/api/v1/interviews/sessions'), () =>
        HttpResponse.json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }),
      ),
    )
  })

  /** 서버가 탈퇴와 함께 SSE를 닫는 것을 미리 닫아 흉내 낸다 (열린 목 스트림을 로그아웃이 끊으면 undici가 테스트 밖 예외를 낸다) */
  async function renderHistory() {
    const sse = mockSse()
    const router = createMemoryRouter(routes, { initialEntries: ['/history'] })
    render(<RouterProvider router={router} />)
    await vi.waitFor(() => expect(sse.connections).toHaveLength(1))
    sse.latest().close()
    return { router, sse }
  }

  async function openDialog() {
    await userEvent.click(await screen.findByRole('button', { name: '회원 탈퇴' }))
    return within(await screen.findByRole('alertdialog', { name: '정말 탈퇴할까요?' }))
  }

  /** 탈퇴 요청에 204로 답하고 받은 본문을 모은다. logout 요청 수도 센다 */
  function serveWithdrawal() {
    const seen = { bodies: [] as unknown[], logouts: 0 }
    server.use(
      http.post(WITHDRAWAL_URL, async ({ request }) => {
        seen.bodies.push(await request.json())
        return new HttpResponse(null, { status: 204 })
      }),
      http.post(url('/api/v1/auth/logout'), () => {
        seen.logouts++
        return new HttpResponse(null, { status: 204 })
      }),
    )
    return seen
  }

  it('삭제되는 내용을 안내하고, 비밀번호로 탈퇴하면 로그아웃 상태로 로그인 화면에 간다', async () => {
    const seen = serveWithdrawal()
    const { router, sse } = await renderHistory()
    const dialog = await openDialog()
    expect(dialog.getByText(/되돌릴 수 없습니다/)).toBeInTheDocument()
    expect(dialog.getByRole('list', { name: '삭제되는 내용' })).toHaveTextContent('면접과 답변리포트알림Google 연동')
    expect(dialog.getByRole('button', { name: '탈퇴하기' })).toHaveAttribute('aria-disabled', 'true')
    await userEvent.type(dialog.getByLabelText('현재 비밀번호'), 'oldpass12{Enter}')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(seen).toEqual({ bodies: [{ currentPassword: 'oldpass12' }], logouts: 0 })
    expect(getAccessToken()).toBeNull()
    expect(await screen.findByText('회원 탈퇴가 끝났습니다.')).toBeInTheDocument()
    expect(sse.connections).toHaveLength(1)
  })

  it('비밀번호가 없는 계정은 이메일을 보내고, EMAIL_MISMATCH를 입력란 아래에 보여준다', async () => {
    server.use(
      http.get(url('/api/v1/users/me'), () => HttpResponse.json({ ...meResponse, hasPassword: false })),
      http.post(WITHDRAWAL_URL, () => errorResponse(400, 'EMAIL_MISMATCH', '다름')),
    )
    const { router } = await renderHistory()
    const dialog = await openDialog()
    expect(dialog.queryByLabelText('현재 비밀번호')).not.toBeInTheDocument()
    await userEvent.type(dialog.getByLabelText('이메일'), 'User@example.com')
    await userEvent.click(dialog.getByRole('button', { name: '탈퇴하기' }))
    expect(await dialog.findByText(/가입한 이메일과 다릅니다/)).toBeInTheDocument()

    const seen = serveWithdrawal()
    await userEvent.clear(dialog.getByLabelText('이메일'))
    await userEvent.type(dialog.getByLabelText('이메일'), 'user@example.com')
    await userEvent.click(dialog.getByRole('button', { name: '탈퇴하기' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(seen.bodies).toEqual([{ email: 'user@example.com' }])
  })

  it.each([
    [400, 'INVALID_CURRENT_PASSWORD', '현재 비밀번호가 올바르지 않습니다.'],
    [423, 'ACCOUNT_LOCKED', /계정이 30분 동안 잠겼습니다/],
    [500, 'INTERNAL_ERROR', '서버 오류'],
  ] as const)('%i %s이면 안내하고 로그인을 유지한다', async (status, code, text) => {
    server.use(http.post(WITHDRAWAL_URL, () => errorResponse(status, code, '서버 오류')))
    const { router } = await renderHistory()
    const dialog = await openDialog()
    await userEvent.type(dialog.getByLabelText('현재 비밀번호'), 'wrongpass')
    await userEvent.click(dialog.getByRole('button', { name: '탈퇴하기' }))
    expect(await dialog.findByText(text)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/history')
    expect(getAccessToken()).not.toBeNull()
  })

  it('이미 탈퇴한 계정(USER_NOT_FOUND)이면 로그아웃한다', async () => {
    const seen = serveWithdrawal()
    server.use(http.post(WITHDRAWAL_URL, () => errorResponse(404, 'USER_NOT_FOUND', '없음')))
    const { router } = await renderHistory()
    const dialog = await openDialog()
    await userEvent.type(dialog.getByLabelText('현재 비밀번호'), 'oldpass12')
    await userEvent.click(dialog.getByRole('button', { name: '탈퇴하기' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(seen.logouts).toBe(1)
  })

  it('취소하면 요청을 보내지 않는다', async () => {
    const seen = serveWithdrawal()
    await renderHistory()
    const dialog = await openDialog()
    await userEvent.type(dialog.getByLabelText('현재 비밀번호'), 'oldpass12')
    await userEvent.click(dialog.getByRole('button', { name: '취소' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(seen.bodies).toEqual([])
  })
})
