import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { UpdateUserRequest, UserResponse } from '@/api/types'
import { routes } from '@/routes'
import { getRefreshToken } from '@/auth/token-store'
import {
  errorResponse,
  http,
  HttpResponse,
  meResponse,
  mockSse,
  server,
  signInAsUser,
  tokenResponse,
  url,
} from '@/test/server'

const ME_PATH = '/api/v1/users/me'

function renderHistory() {
  const router = createMemoryRouter(routes, { initialEntries: ['/history'] })
  render(<RouterProvider router={router} />)
  return router
}

/** GET /users/me가 user를 돌려주게 한다 (인증 복구용 호출 포함) */
function serveMe(user: UserResponse) {
  server.use(http.get(url(ME_PATH), () => HttpResponse.json(user)))
}

async function findProfile() {
  return within(await screen.findByRole('region', { name: '내 프로필' }))
}

describe('마이페이지 내 프로필 (/history)', () => {
  beforeEach(() => {
    signInAsUser()
    server.use(
      http.get(url('/api/v1/interviews/sessions'), () =>
        HttpResponse.json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }),
      ),
    )
  })

  it('프로필 정보를 보여주고, 소셜 연동이 없으면 안내 문구를 보여준다', async () => {
    renderHistory()
    const profile = await findProfile()
    const dl = await profile.findByLabelText('프로필 정보')
    expect(dl).toHaveTextContent('홍길동')
    expect(dl).toHaveTextContent('user@example.com')
    expect(dl).toHaveTextContent('010-1234-5678')
    expect(dl).toHaveTextContent('1998.03.15')
    expect(dl).toHaveTextContent('남성')
    expect(dl).toHaveTextContent('2026.12.01')
    expect(profile.getByText('연동된 소셜 계정이 없습니다.')).toBeInTheDocument()
    expect(profile.queryByRole('list', { name: '연동된 소셜 계정' })).not.toBeInTheDocument()
  })

  it('소셜 연동이 있으면 제공자와 연동일을 보여주고 추가·해제 버튼은 없다', async () => {
    serveMe({
      ...meResponse,
      phoneNumber: null,
      birthDate: null,
      gender: null,
      oauthConnections: [{ provider: 'GOOGLE', connectedAt: '2026-12-12T13:33:10.123456' }],
    })
    renderHistory()
    const profile = await findProfile()
    const list = await profile.findByRole('list', { name: '연동된 소셜 계정' })
    const item = within(list).getByRole('listitem')
    expect(item).toHaveTextContent('Google')
    expect(item).toHaveTextContent('2026.12.12 연동')
    expect(within(item).queryByRole('button')).not.toBeInTheDocument()
    expect(profile.queryByText('연동된 소셜 계정이 없습니다.')).not.toBeInTheDocument()
    // 비어 있는 항목은 미입력으로 표시
    expect(profile.getAllByText('미입력')).toHaveLength(3)
  })

  it('수정 후 저장하면 바뀐 항목만 PATCH로 보내고 화면과 헤더의 사용자 정보를 갱신한다', async () => {
    const user = userEvent.setup()
    let patchBody: UpdateUserRequest | null = null
    server.use(
      http.patch(url(ME_PATH), async ({ request }) => {
        patchBody = (await request.json()) as UpdateUserRequest
        return HttpResponse.json({ ...meResponse, ...patchBody })
      }),
    )
    renderHistory()
    const profile = await findProfile()
    await user.click(await profile.findByRole('button', { name: '수정' }))

    const name = profile.getByLabelText('이름')
    await user.clear(name)
    await user.type(name, '김철수')
    const phone = profile.getByLabelText('전화번호')
    await user.clear(phone)
    await user.type(phone, '010-9999-8888')
    await user.selectOptions(profile.getByLabelText('성별'), 'F')
    await user.click(profile.getByRole('button', { name: '저장' }))

    const dl = await profile.findByLabelText('프로필 정보')
    expect(dl).toHaveTextContent('김철수')
    expect(dl).toHaveTextContent('010-9999-8888')
    expect(dl).toHaveTextContent('여성')
    expect(patchBody).toEqual({ name: '김철수', phoneNumber: '010-9999-8888', gender: 'F' })
    // 인증 컨텍스트도 갱신되어 이력 머리말의 이름이 바뀐다
    expect(screen.getByText('김철수님이 진행한 모의 면접 기록입니다.')).toBeInTheDocument()
    expect(await screen.findByText('프로필을 저장했습니다.')).toBeInTheDocument()
  })

  it('클라이언트 검증에 걸리면 요청하지 않고 해당 필드에 오류를 보여준다', async () => {
    const user = userEvent.setup()
    let patched = false
    server.use(
      http.patch(url(ME_PATH), () => {
        patched = true
        return HttpResponse.json(meResponse)
      }),
    )
    renderHistory()
    const profile = await findProfile()
    await user.click(await profile.findByRole('button', { name: '수정' }))

    await user.clear(profile.getByLabelText('이름'))
    const phone = profile.getByLabelText('전화번호')
    await user.clear(phone)
    await user.type(phone, '010-12')
    const birth = profile.getByLabelText('생년월일')
    await user.clear(birth)
    await user.type(birth, '2999-01-01')
    await user.click(profile.getByRole('button', { name: '저장' }))

    expect(profile.getByLabelText('이름')).toHaveAccessibleDescription('이름을 입력해 주세요.')
    expect(phone).toHaveAccessibleDescription('전화번호는 숫자와 -로 9~20자 입력해 주세요.')
    expect(birth).toHaveAccessibleDescription('생년월일은 오늘 이전 날짜여야 합니다.')
    expect(phone).toHaveAttribute('aria-invalid', 'true')
    expect(patched).toBe(false)
  })

  it('등록된 전화번호·생년월일·성별을 비우고 저장하면 null로 보내 지우고 미입력으로 보여준다', async () => {
    const user = userEvent.setup()
    let patchBody: UpdateUserRequest | null = null
    server.use(
      http.patch(url(ME_PATH), async ({ request }) => {
        patchBody = (await request.json()) as UpdateUserRequest
        return HttpResponse.json({ ...meResponse, ...patchBody })
      }),
    )
    renderHistory()
    const profile = await findProfile()
    await user.click(await profile.findByRole('button', { name: '수정' }))

    await user.clear(profile.getByLabelText('전화번호'))
    await user.clear(profile.getByLabelText('생년월일'))
    await user.selectOptions(profile.getByLabelText('성별'), '선택 안 함')
    await user.click(profile.getByRole('button', { name: '저장' }))

    const dl = await profile.findByLabelText('프로필 정보')
    expect(patchBody).toEqual({ phoneNumber: null, birthDate: null, gender: null })
    expect(within(dl).getAllByText('미입력')).toHaveLength(3)
  })

  it('비어 있던 항목을 비운 채로 두면 보내지 않는다', async () => {
    const user = userEvent.setup()
    serveMe({ ...meResponse, phoneNumber: null, birthDate: null, gender: null })
    let patchBody: UpdateUserRequest | null = null
    server.use(
      http.patch(url(ME_PATH), async ({ request }) => {
        patchBody = (await request.json()) as UpdateUserRequest
        return HttpResponse.json({ ...meResponse, phoneNumber: null, birthDate: null, gender: null, ...patchBody })
      }),
    )
    renderHistory()
    const profile = await findProfile()
    await user.click(await profile.findByRole('button', { name: '수정' }))
    await user.type(profile.getByLabelText('이름'), '2')
    await user.click(profile.getByRole('button', { name: '저장' }))

    await profile.findByLabelText('프로필 정보')
    expect(patchBody).toEqual({ name: '홍길동2' })
  })

  it('서버 INVALID_INPUT의 fieldErrors를 해당 필드에 보여준다', async () => {
    const user = userEvent.setup()
    server.use(
      http.patch(url(ME_PATH), () =>
        errorResponse(400, 'INVALID_INPUT', '입력값이 올바르지 않습니다.', [
          { field: 'birthDate', message: '과거 날짜여야 합니다' },
        ]),
      ),
    )
    renderHistory()
    const profile = await findProfile()
    await user.click(await profile.findByRole('button', { name: '수정' }))
    const birth = profile.getByLabelText('생년월일')
    await user.clear(birth)
    await user.type(birth, '2000-01-01')
    await user.click(profile.getByRole('button', { name: '저장' }))

    await waitFor(() => expect(birth).toHaveAccessibleDescription('과거 날짜여야 합니다'))
    // 폼은 열린 채 입력값을 유지한다
    expect(birth).toHaveValue('2000-01-01')
  })

  it('409 DUPLICATE_PHONE_NUMBER는 전화번호 필드에 보여준다', async () => {
    const user = userEvent.setup()
    server.use(
      http.patch(url(ME_PATH), () => errorResponse(409, 'DUPLICATE_PHONE_NUMBER', '이미 사용 중인 전화번호입니다.')),
    )
    renderHistory()
    const profile = await findProfile()
    await user.click(await profile.findByRole('button', { name: '수정' }))
    const phone = profile.getByLabelText('전화번호')
    await user.clear(phone)
    await user.type(phone, '010-0000-0000')
    await user.click(profile.getByRole('button', { name: '저장' }))

    await waitFor(() => expect(phone).toHaveAccessibleDescription('이미 사용 중인 전화번호입니다.'))
    expect(screen.getByRole('button', { name: '저장' })).toBeEnabled()
  })

  it('서버 장애(503)면 폼 상단에 재시도 안내를 보여준다', async () => {
    const user = userEvent.setup()
    server.use(http.patch(url(ME_PATH), () => errorResponse(503, 'INTERNAL_ERROR')))
    renderHistory()
    const profile = await findProfile()
    await user.click(await profile.findByRole('button', { name: '수정' }))
    await user.type(profile.getByLabelText('이름'), '2')
    await user.click(profile.getByRole('button', { name: '저장' }))
    const alert = await profile.findByRole('alert')
    expect(alert).toHaveTextContent('프로필을 저장하지 못했습니다')
    expect(alert).toHaveTextContent('잠시 후 다시 저장해 주세요.')
  })

  it('바뀐 항목이 없으면 요청 없이 수정을 닫고, 취소하면 입력을 버린다', async () => {
    const user = userEvent.setup()
    let patched = false
    server.use(
      http.patch(url(ME_PATH), () => {
        patched = true
        return HttpResponse.json(meResponse)
      }),
    )
    renderHistory()
    const profile = await findProfile()
    await user.click(await profile.findByRole('button', { name: '수정' }))
    await user.click(profile.getByRole('button', { name: '저장' }))
    expect(await profile.findByLabelText('프로필 정보')).toBeInTheDocument()

    await user.click(profile.getByRole('button', { name: '수정' }))
    await user.type(profile.getByLabelText('이름'), '변경')
    await user.click(profile.getByRole('button', { name: '취소' }))
    expect(profile.getByLabelText('프로필 정보')).toHaveTextContent('홍길동')
    expect(profile.getByLabelText('프로필 정보')).not.toHaveTextContent('홍길동변경')
    expect(patched).toBe(false)
  })

  it('프로필 조회가 실패하면 오류와 다시 시도를 보여준다', async () => {
    const user = userEvent.setup()
    // 인증 복구용 첫 조회는 성공시키고, 프로필 영역 조회만 실패시킨다
    let calls = 0
    server.use(
      http.get(url(ME_PATH), () => {
        calls += 1
        return calls === 2 ? errorResponse(500, 'INTERNAL_ERROR') : HttpResponse.json(meResponse)
      }),
    )
    renderHistory()
    const profile = await findProfile()
    expect(await profile.findByText('프로필을 불러오지 못했습니다')).toBeInTheDocument()
    await user.click(profile.getByRole('button', { name: '다시 시도' }))
    expect(await profile.findByLabelText('프로필 정보')).toHaveTextContent('홍길동')
  })
})

describe('마이페이지 비밀번호 변경', () => {
  beforeEach(() => {
    signInAsUser()
    server.use(
      http.get(url('/api/v1/interviews/sessions'), () =>
        HttpResponse.json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 }),
      ),
    )
  })

  async function openPasswordChange() {
    const profile = await findProfile()
    await userEvent.click(await profile.findByRole('button', { name: '비밀번호 변경' }))
    return within(screen.getByRole('form', { name: '비밀번호 변경' }))
  }

  async function fill(form: ReturnType<typeof within>, current = 'oldpass12', next = 'newpass12', confirm = next) {
    await userEvent.type(form.getByLabelText('현재 비밀번호'), current)
    await userEvent.type(form.getByLabelText('새 비밀번호'), next)
    await userEvent.type(form.getByLabelText('새 비밀번호 확인'), confirm)
    await userEvent.click(form.getByRole('button', { name: '비밀번호 바꾸기' }))
  }

  it('Google로만 가입한 계정(hasPassword false)에는 비밀번호 변경 메뉴가 없다', async () => {
    serveMe({ ...meResponse, hasPassword: false })
    renderHistory()
    const profile = await findProfile()
    expect(await profile.findByRole('button', { name: '수정' })).toBeInTheDocument()
    expect(profile.queryByRole('button', { name: '비밀번호 변경' })).not.toBeInTheDocument()
  })

  it('성공하면 저장 토큰을 지우고 로그인 화면으로 보낸다', async () => {
    const sse = mockSse()
    let body: unknown
    server.use(
      http.put(url('/api/v1/users/me/password'), async ({ request }) => {
        body = await request.json()
        return new HttpResponse(null, { status: 204 })
      }),
      http.post(url('/api/v1/auth/logout'), () => new HttpResponse(null, { status: 204 })),
    )
    const router = renderHistory()
    await vi.waitFor(() => expect(sse.connections).toHaveLength(1))
    // 열린 목 스트림을 로그아웃이 끊으면 undici가 테스트 밖 예외를 낸다. 미리 닫아 둔다 (재연결 전에 로그아웃된다)
    sse.latest().close()
    await fill(await openPasswordChange())
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(body).toEqual({ currentPassword: 'oldpass12', newPassword: 'newpass12' })
    expect(getRefreshToken()).toBeNull()
    expect(await screen.findByText('비밀번호가 바뀌어 다시 로그인해 주세요.')).toBeInTheDocument()
  })

  it('INVALID_CURRENT_PASSWORD(400)는 현재 비밀번호 아래에 보여주고 로그인을 유지한다', async () => {
    let refreshed = false
    server.use(
      http.put(url('/api/v1/users/me/password'), () =>
        errorResponse(400, 'INVALID_CURRENT_PASSWORD', '현재 비밀번호가 틀렸습니다'),
      ),
    )
    const router = renderHistory()
    const form = await openPasswordChange()
    // 토큰 재발급을 타지 않는다 (복구용 refresh 뒤에 감시한다)
    server.use(
      http.post(url('/api/v1/auth/refresh'), () => {
        refreshed = true
        return HttpResponse.json(tokenResponse(9))
      }),
    )
    await fill(form)
    expect(await form.findByText('현재 비밀번호가 올바르지 않습니다.')).toBeInTheDocument()
    expect(refreshed).toBe(false)
    expect(router.state.location.pathname).toBe('/history')
    expect(getRefreshToken()).not.toBeNull()
  })

  it('ACCOUNT_LOCKED·PASSWORD_NOT_SET을 안내한다', async () => {
    server.use(http.put(url('/api/v1/users/me/password'), () => errorResponse(423, 'ACCOUNT_LOCKED', '잠김')))
    renderHistory()
    const form = await openPasswordChange()
    await fill(form)
    expect(await form.findByText(/계정이 30분 동안 잠겼습니다/)).toBeInTheDocument()

    server.use(http.put(url('/api/v1/users/me/password'), () => errorResponse(409, 'PASSWORD_NOT_SET', '없음')))
    await userEvent.click(form.getByRole('button', { name: '비밀번호 바꾸기' }))
    expect(await form.findByText('Google로 가입한 계정은 비밀번호가 없어 바꿀 수 없습니다.')).toBeInTheDocument()
  })

  it('새 비밀번호 확인이 다르면 보내지 않는다', async () => {
    renderHistory()
    const form = await openPasswordChange()
    await fill(form, 'oldpass12', 'newpass12', 'newpass13')
    expect(await form.findByText('새 비밀번호가 일치하지 않습니다.')).toBeInTheDocument()
  })
})
