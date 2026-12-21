import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import type { SessionStatus } from '@/api/types'
import { routes } from '@/routes'
import {
  errorResponse,
  http,
  HttpResponse,
  mockSse,
  reportResponse,
  server,
  sessionDetail,
  signInAsUser,
  url,
} from '@/test/server'

const SESSION_PATH = '/api/v1/interviews/sessions/42'

/** 세션 상태를 바꿀 수 있는 상세·리포트 핸들러. 호출 수를 센다 */
function mockSession(initial: SessionStatus) {
  const state = { status: initial, sessionCalls: 0, reportCalls: 0, finishCalls: 0 }
  server.use(
    http.get(url(SESSION_PATH), () => {
      state.sessionCalls++
      return HttpResponse.json(sessionDetail({ status: state.status }))
    }),
    http.get(url(`${SESSION_PATH}/report`), () => {
      state.reportCalls++
      return state.status === 'COMPLETED'
        ? HttpResponse.json(reportResponse())
        : errorResponse(409, 'REPORT_NOT_READY', '리포트가 아직 생성되지 않았습니다.')
    }),
  )
  return state
}

function renderReport(path = '/report/42') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

const ANALYZING_TITLE = 'AI가 답변을 분석하고 있습니다'
const DASHBOARD_TITLE = '면접 결과 코칭 리포트'
const FAILED_TITLE = '리포트 생성에 실패했습니다'

async function expectDashboard() {
  expect(await screen.findByRole('heading', { name: DASHBOARD_TITLE })).toBeInTheDocument()
  expect(screen.getByRole('img', { name: '종합 점수 87.5점' })).toBeInTheDocument()
}

describe('리포트 화면 (/report/:sessionId)', () => {
  beforeEach(() => {
    signInAsUser()
  })

  it('COMPLETED면 종합 점수·범주 점수·총평·강점·보완점·문항별 피드백을 보여준다', async () => {
    mockSession('COMPLETED')
    renderReport()
    await expectDashboard()

    const categories = screen.getByRole('list', { name: '범주별 점수' })
    expect(
      within(categories)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['직무 전문성90', '논리성85', '전달력88', '태도·인성87'])
    expect(screen.getByText('전반적으로 논리적인 답변이었습니다.')).toBeInTheDocument()
    expect(screen.getByText('경험을 구체적인 수치로 설명했습니다.')).toBeInTheDocument()
    expect(screen.getByText('결론을 먼저 말하면 더 좋습니다.')).toBeInTheDocument()
    expect(screen.getByText('정보통신(IT)')).toBeInTheDocument()
    expect(screen.getByText(/2026\.12\.11 10:00 · 소요 시간 12분/)).toBeInTheDocument()

    // 첫 문항은 펼쳐져 있다: 내 답변·AI 피드백·모범 답안 요약
    expect(screen.getAllByTestId('report-question')).toHaveLength(3)
    expect(screen.getByText('백엔드 개발자 홍길동입니다.')).toBeInTheDocument()
    expect(screen.getByText('핵심 경험을 잘 짚었습니다.')).toBeInTheDocument()
    expect(screen.getByText('지원 동기와 핵심 역량을 연결해 말한다.')).toBeInTheDocument()
    // 꼬리 질문 배지, 소수 점수, SKIPPED 문항 점수 없음
    expect(screen.getByText('꼬리 질문')).toBeInTheDocument()
    expect(screen.getByText('70.3')).toBeInTheDocument()
    expect(screen.getByText('점수 없음')).toBeInTheDocument()
  })

  it('SKIPPED 문항과 무응답 문항은 안내 문구로 보여준다', async () => {
    mockSession('COMPLETED')
    renderReport()
    await expectDashboard()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /그때 병목은 무엇이었나요/ }))
    expect(await screen.findByText('무응답')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /협업 경험을 말해 주세요/ }))
    expect(await screen.findByText('답변하지 않고 종료한 문항입니다.')).toBeInTheDocument()
  })

  it('NO_ANSWER면 답변이 없어 종료됨과 이동 링크만 보여주고 리포트를 조회하지 않는다', async () => {
    const session = mockSession('NO_ANSWER')
    renderReport()
    expect(await screen.findByRole('heading', { name: '답변이 없어 종료됨' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '새 면접 시작' })).toHaveAttribute('href', '/setup')
    expect(screen.getByRole('link', { name: '면접 이력 보기' })).toHaveAttribute('href', '/history')
    expect(screen.queryByRole('button', { name: /다시 분석/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: ANALYZING_TITLE })).not.toBeInTheDocument()
    expect(session.reportCalls).toBe(0)
  })

  it('ABANDONED면 중단된 이유와 이동 링크만 보여주고 리포트를 조회하지 않는다', async () => {
    const session = mockSession('ABANDONED')
    renderReport()
    expect(await screen.findByRole('heading', { name: '중단된 면접입니다' })).toBeInTheDocument()
    expect(screen.getByText(/24시간 안에 끝내지 않아/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '새 면접 시작' })).toHaveAttribute('href', '/setup')
    expect(screen.getByRole('link', { name: '면접 이력 보기' })).toHaveAttribute('href', '/history')
    expect(screen.queryByRole('button', { name: /다시 분석/ })).not.toBeInTheDocument()
    expect(session.reportCalls).toBe(0)
  })

  it('주소의 ?status= 쿼리가 아니라 서버 세션 상태로 화면을 정한다', async () => {
    mockSession('ANALYZING')
    renderReport('/report/42?status=COMPLETED')
    expect(await screen.findByRole('heading', { name: ANALYZING_TITLE })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: DASHBOARD_TITLE })).not.toBeInTheDocument()
  })

  it('ANALYZING에서 이 세션의 REPORT_READY를 받으면 바로 대시보드를 보여주고 알림 배지·토스트를 띄운다', async () => {
    const sse = mockSse()
    const session = mockSession('ANALYZING')
    renderReport()
    expect(await screen.findByRole('heading', { name: ANALYZING_TITLE })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('sse-connection')).toHaveAttribute('data-state', 'open'))
    expect(session.reportCalls).toBe(0)

    session.status = 'COMPLETED'
    sse.latest().send('REPORT_READY', { sessionId: 42, reportId: 305, totalScore: 87.5 }, 'evt-1')

    await expectDashboard()
    expect(screen.getByRole('button', { name: '알림 1개 읽지 않음' })).toBeInTheDocument()
    expect(await screen.findByText('면접 리포트가 완성되었습니다')).toBeInTheDocument()
  })

  it('같은 SSE id 이벤트가 다시 와도 알림은 한 번만 쌓인다', async () => {
    const sse = mockSse()
    mockSession('COMPLETED')
    renderReport()
    await expectDashboard()
    await waitFor(() => expect(sse.connections).toHaveLength(1))

    sse.latest().send('REPORT_READY', { sessionId: 42, reportId: 305, totalScore: 87.5 }, 'evt-1')
    sse.latest().send('REPORT_READY', { sessionId: 42, reportId: 305, totalScore: 87.5 }, 'evt-1')
    expect(await screen.findByRole('button', { name: '알림 1개 읽지 않음' })).toBeInTheDocument()

    sse.latest().send('REPORT_FAILED', { sessionId: 99 }, 'evt-2')
    expect(await screen.findByRole('button', { name: '알림 2개 읽지 않음' })).toBeInTheDocument()

    // 메뉴를 열었다 닫으면 읽음 처리된다 (클라이언트 상태)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '알림 2개 읽지 않음' }))
    expect(await screen.findByRole('menuitem', { name: /리포트 생성에 실패했습니다/ })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(await screen.findByRole('button', { name: '알림' })).toBeInTheDocument()
  })

  it('다른 세션의 알림이면 다시 조회하지 않는다', async () => {
    const sse = mockSse()
    const session = mockSession('ANALYZING')
    renderReport()
    expect(await screen.findByRole('heading', { name: ANALYZING_TITLE })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('sse-connection')).toHaveAttribute('data-state', 'open'))
    const calls = session.sessionCalls

    sse.latest().send('REPORT_READY', { sessionId: 7, reportId: 1, totalScore: 50 }, 'evt-other')
    expect(await screen.findByRole('button', { name: '알림 1개 읽지 않음' })).toBeInTheDocument()
    expect(session.sessionCalls).toBe(calls)
    expect(screen.getByRole('heading', { name: ANALYZING_TITLE })).toBeInTheDocument()
  })

  it('REPORT_FAILED를 받으면 실패 화면으로 바뀌고, 재분석하면 finish 202 응답대로 분석 중 화면이 된다', async () => {
    const sse = mockSse()
    const session = mockSession('ANALYZING')
    server.use(
      http.post(url(`${SESSION_PATH}/finish`), () => {
        session.finishCalls++
        session.status = 'ANALYZING'
        return HttpResponse.json({ sessionId: 42, status: 'ANALYZING' }, { status: 202 })
      }),
    )
    renderReport()
    expect(await screen.findByRole('heading', { name: ANALYZING_TITLE })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('sse-connection')).toHaveAttribute('data-state', 'open'))

    session.status = 'FAILED'
    sse.latest().send('REPORT_FAILED', { sessionId: 42 }, 'evt-f')
    expect(await screen.findByRole('heading', { name: FAILED_TITLE })).toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '다시 분석 요청하기' }))
    expect(await screen.findByRole('heading', { name: ANALYZING_TITLE })).toBeInTheDocument()
    expect(session.finishCalls).toBe(1)
  })

  it('재분석 요청이 실패하면 안내를 보여주고 다시 누를 수 있다 (자동 재시도하지 않음)', async () => {
    const session = mockSession('FAILED')
    server.use(
      http.post(url(`${SESSION_PATH}/finish`), () => {
        session.finishCalls++
        return errorResponse(503, 'AI_WORKER_UNAVAILABLE', 'AI 서버가 응답하지 않습니다.')
      }),
    )
    renderReport()
    expect(await screen.findByRole('heading', { name: FAILED_TITLE })).toBeInTheDocument()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '다시 분석 요청하기' }))
    expect(await screen.findByText(/재분석 요청에 실패했습니다\. AI 서버가 응답하지 않습니다\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '다시 분석 요청하기' })).toBeEnabled()
    expect(session.finishCalls).toBe(1)
  })

  it('재분석 중 세션이 이미 완료됐으면(409 INVALID_SESSION_STATUS) 다시 조회해 리포트를 보여준다', async () => {
    const session = mockSession('FAILED')
    server.use(
      http.post(url(`${SESSION_PATH}/finish`), () => {
        session.status = 'COMPLETED'
        return errorResponse(409, 'INVALID_SESSION_STATUS')
      }),
    )
    renderReport()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: '다시 분석 요청하기' }))
    await expectDashboard()
  })

  it('SSE가 다시 연결되면 세션 상태를 다시 조회해 놓친 완료 이벤트를 보완한다', async () => {
    const sse = mockSse()
    const session = mockSession('ANALYZING')
    renderReport()
    expect(await screen.findByRole('heading', { name: ANALYZING_TITLE })).toBeInTheDocument()
    await waitFor(() => expect(sse.connections).toHaveLength(1))

    // 연결이 끊긴 사이 리포트가 완성됨 (이벤트는 오지 않음). 연결 직후 닫혀 첫 재연결 간격(1초)을 기다린다
    session.status = 'COMPLETED'
    sse.latest().close()

    expect(await screen.findByRole('heading', { name: DASHBOARD_TITLE }, { timeout: 3000 })).toBeInTheDocument()
    expect(sse.connections).toHaveLength(2)
  })

  it('FAILED 화면도 다시 연결되면 다시 조회한다 (늦게 성공한 리포트)', async () => {
    const sse = mockSse()
    const session = mockSession('FAILED')
    renderReport()
    expect(await screen.findByRole('heading', { name: FAILED_TITLE })).toBeInTheDocument()
    await waitFor(() => expect(sse.connections).toHaveLength(1))

    session.status = 'COMPLETED'
    sse.latest().close()
    expect(await screen.findByRole('heading', { name: DASHBOARD_TITLE }, { timeout: 3000 })).toBeInTheDocument()
  })

  it('수동 새로고침으로 상태를 다시 조회한다', async () => {
    const session = mockSession('ANALYZING')
    renderReport()
    expect(await screen.findByRole('heading', { name: ANALYZING_TITLE })).toBeInTheDocument()

    session.status = 'FAILED'
    await userEvent.setup().click(screen.getByRole('button', { name: '상태 새로고침' }))
    expect(await screen.findByRole('heading', { name: FAILED_TITLE })).toBeInTheDocument()
  })

  it('다른 사용자·없는 세션(404 SESSION_NOT_FOUND)은 안내와 이력 이동을 보여준다', async () => {
    server.use(http.get(url(SESSION_PATH), () => errorResponse(404, 'SESSION_NOT_FOUND')))
    renderReport()
    expect(await screen.findByRole('heading', { name: '면접 기록을 찾을 수 없습니다' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '면접 이력 보기' })).toHaveAttribute('href', '/history')
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument()
  })

  it('조회가 실패하면 에러 화면에서 다시 시도할 수 있다', async () => {
    let fail = true
    server.use(
      http.get(url(SESSION_PATH), () =>
        fail ? errorResponse(500, 'INTERNAL_ERROR', '서버 오류입니다.') : HttpResponse.json(sessionDetail()),
      ),
    )
    renderReport()
    expect(await screen.findByRole('heading', { name: '리포트를 불러오지 못했습니다' })).toBeInTheDocument()
    expect(screen.getByText('서버 오류입니다.')).toBeInTheDocument()

    fail = false
    await userEvent.setup().click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByRole('heading', { name: ANALYZING_TITLE })).toBeInTheDocument()
  })

  it('IN_PROGRESS 세션은 면접 이어가기를 안내한다', async () => {
    mockSession('IN_PROGRESS')
    renderReport()
    expect(await screen.findByRole('heading', { name: '아직 진행 중인 면접입니다' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '면접 이어가기' })).toHaveAttribute('href', '/interview/42')
  })
})
