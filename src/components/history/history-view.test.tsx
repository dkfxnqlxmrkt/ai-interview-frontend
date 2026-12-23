import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PageResponse, SessionSummaryResponse } from '@/api/types'
import { routes } from '@/routes'
import { errorResponse, http, HttpResponse, mockSse, server, signInAsUser, url } from '@/test/server'

const LIST_PATH = '/api/v1/interviews/sessions'

function summary(overrides: Partial<SessionSummaryResponse>): SessionSummaryResponse {
  return {
    sessionId: 1,
    occupation: 'ICT',
    experience: 'NEW',
    status: 'COMPLETED',
    totalScore: 80,
    questionCount: 5,
    createdAt: '2026-12-10T09:00:00',
    completedAt: '2026-12-10T09:20:00',
    ...overrides,
  }
}

function page(content: SessionSummaryResponse[], pageNo = 0, totalElements = content.length, size = 20) {
  const body: PageResponse<SessionSummaryResponse> = {
    content,
    page: pageNo,
    size,
    totalElements,
    totalPages: Math.ceil(totalElements / size),
  }
  return HttpResponse.json(body)
}

function renderHistory() {
  const router = createMemoryRouter(routes, { initialEntries: ['/history'] })
  render(<RouterProvider router={router} />)
  return router
}

describe('면접 이력 (/history)', () => {
  beforeEach(() => {
    signInAsUser()
  })

  it('계정 설정으로 옮긴 프로필·비밀번호 변경·회원 탈퇴를 보여주지 않는다', async () => {
    server.use(http.get(url(LIST_PATH), () => page([])))
    renderHistory()
    expect(await screen.findByText('아직 진행한 면접이 없어요')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '내 프로필' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '비밀번호 변경' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '회원 탈퇴' })).not.toBeInTheDocument()
  })

  it('이력을 응시일·직무·경력·상태 배지·종합 점수로 보여주고 리포트로 연결한다', async () => {
    const requested: string[] = []
    server.use(
      http.get(url(LIST_PATH), ({ request }) => {
        requested.push(new URL(request.url).search)
        return page([
          summary({ sessionId: 3, status: 'ANALYZING', totalScore: null, createdAt: '2026-12-11T10:00:00' }),
          summary({ sessionId: 2, status: 'FAILED', totalScore: null, occupation: 'BM', experience: 'EXPERIENCED' }),
          summary({ sessionId: 1, totalScore: 87.5 }),
        ])
      }),
    )
    renderHistory()

    const list = await screen.findByRole('list', { name: '면접 이력' })
    const rows = within(list).getAllByRole('link')
    expect(rows.map((r) => r.getAttribute('href'))).toEqual(['/report/3', '/report/2', '/report/1'])
    expect(rows[0]).toHaveTextContent('2026.12.11')
    expect(rows[0]).toHaveTextContent('정보통신(IT)')
    expect(rows[0]).toHaveTextContent('분석 중')
    expect(rows[0]).toHaveTextContent('-')
    expect(rows[1]).toHaveTextContent('경영·사무')
    expect(rows[1]).toHaveTextContent('경력')
    expect(rows[1]).toHaveTextContent('분석 실패')
    expect(rows[2]).toHaveTextContent('분석 완료')
    expect(rows[2]).toHaveTextContent('87.5')
    expect(screen.getByText('3회')).toBeInTheDocument()
    expect(screen.getByText('87.5점')).toBeInTheDocument()
    expect(requested).toEqual(['?page=0&size=20'])
  })

  it('답변 없이 끝난 면접(NO_ANSWER)은 답변이 없어 종료됨으로 보여준다', async () => {
    server.use(http.get(url(LIST_PATH), () => page([summary({ status: 'NO_ANSWER', totalScore: null })])))
    renderHistory()
    const list = await screen.findByRole('list', { name: '면접 이력' })
    expect(within(list).getByRole('link')).toHaveTextContent('답변이 없어 종료됨')
  })

  it('진행 중 면접은 이어하기 안내와 함께 면접 화면으로, 중단된 면접은 중단됨으로 리포트 화면에 연결한다', async () => {
    server.use(
      http.get(url(LIST_PATH), () =>
        page([
          summary({ sessionId: 2, status: 'IN_PROGRESS', totalScore: null, completedAt: null }),
          summary({ sessionId: 1, status: 'ABANDONED', totalScore: null, completedAt: null }),
        ]),
      ),
    )
    renderHistory()
    const rows = within(await screen.findByRole('list', { name: '면접 이력' })).getAllByRole('link')
    expect(rows[0]).toHaveAttribute('href', '/interview/2')
    expect(rows[0]).toHaveTextContent('시작 후 24시간 안에 이어할 수 있어요')
    expect(rows[1]).toHaveAttribute('href', '/report/1')
    expect(rows[1]).toHaveTextContent('중단됨')
    expect(rows[1]).not.toHaveTextContent('이어할 수 있어요')
  })

  it('이력이 없으면 첫 면접 시작 안내를 보여준다', async () => {
    server.use(http.get(url(LIST_PATH), () => page([])))
    renderHistory()
    expect(await screen.findByRole('heading', { name: '아직 진행한 면접이 없어요' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '첫 모의 면접 시작하기' })).toHaveAttribute('href', '/setup')
  })

  it('조회가 실패하면 안내하고 다시 시도할 수 있다', async () => {
    let fail = true
    server.use(
      http.get(url(LIST_PATH), () =>
        fail ? errorResponse(500, 'INTERNAL_ERROR', '서버 오류입니다.') : page([summary({})]),
      ),
    )
    renderHistory()
    expect(await screen.findByRole('heading', { name: '면접 이력을 불러오지 못했습니다' })).toBeInTheDocument()

    fail = false
    await userEvent.setup().click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByRole('list', { name: '면접 이력' })).toBeInTheDocument()
  })

  it('다음 페이지가 있으면 더 보기로 이어서 불러온다', async () => {
    server.use(
      http.get(url(LIST_PATH), ({ request }) => {
        const pageNo = Number(new URL(request.url).searchParams.get('page'))
        return pageNo === 0
          ? page([summary({ sessionId: 2 })], 0, 2, 1)
          : page([summary({ sessionId: 1, totalScore: 60 })], 1, 2, 1)
      }),
    )
    renderHistory()
    const list = await screen.findByRole('list', { name: '면접 이력' })
    expect(within(list).getAllByRole('link')).toHaveLength(1)
    expect(screen.getByText(/최근 1회/)).toBeInTheDocument()

    await userEvent.setup().click(screen.getByRole('button', { name: '더 보기' }))
    expect(await within(list).findByRole('link', { name: /60/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument()
    expect(screen.getByText('70점')).toBeInTheDocument()
  })

  it('분석 완료 알림을 받으면 이력을 다시 불러와 상태를 맞춘다', async () => {
    const sse = mockSse()
    let status: SessionSummaryResponse['status'] = 'ANALYZING'
    server.use(
      http.get(url(LIST_PATH), () => page([summary({ status, totalScore: status === 'COMPLETED' ? 90 : null })])),
    )
    renderHistory()
    const list = await screen.findByRole('list', { name: '면접 이력' })
    expect(list).toHaveTextContent('분석 중')
    await vi.waitFor(() => expect(sse.connections).toHaveLength(1))

    status = 'COMPLETED'
    sse.latest().send('REPORT_READY', { sessionId: 1, reportId: 1, totalScore: 90 }, 'e1')
    expect(await within(list).findByText('분석 완료')).toBeInTheDocument()
  })

  it('더 보기로 불러온 뒤 알림을 받아도 목록을 첫 페이지로 되돌리지 않고 바뀐 행만 맞춘다', async () => {
    const sse = mockSse()
    let firstStatus: SessionSummaryResponse['status'] = 'ANALYZING'
    server.use(
      http.get(url(LIST_PATH), ({ request }) => {
        const pageNo = Number(new URL(request.url).searchParams.get('page'))
        return pageNo === 0
          ? page([summary({ sessionId: 2, status: firstStatus, totalScore: null })], 0, 2, 1)
          : page([summary({ sessionId: 1, totalScore: 60 })], 1, 2, 1)
      }),
    )
    renderHistory()
    const list = await screen.findByRole('list', { name: '면접 이력' })
    await userEvent.setup().click(screen.getByRole('button', { name: '더 보기' }))
    await waitFor(() => expect(within(list).getAllByRole('link')).toHaveLength(2))
    await vi.waitFor(() => expect(sse.connections).toHaveLength(1))

    firstStatus = 'FAILED'
    sse.latest().send('REPORT_FAILED', { sessionId: 2 }, 'e2')
    expect(await within(list).findByText('분석 실패')).toBeInTheDocument()
    expect(
      within(list)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual(['/report/2', '/report/1'])
  })
})
