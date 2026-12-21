import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/routes'
import { createFakeStream, domError, installMediaDevices } from '@/test/media'
import {
  errorResponse,
  http,
  HttpResponse,
  server,
  sessionDetail,
  sessionResponse,
  signInAsUser,
  url,
} from '@/test/server'
import { installSpeechRecognition, uninstallSpeechRecognition } from '@/test/speech'

function renderSetup() {
  const router = createMemoryRouter(routes, { initialEntries: ['/setup'] })
  render(<RouterProvider router={router} />)
  return router
}

const startButton = () => screen.getByRole('button', { name: /모의 면접 시작하기/ })
/** 세션 생성 실패 후 시작 버튼 이름이 [다시 시도]로 바뀐다 (장치 안내가 없을 때만 유일) */
const retryStartButton = () => screen.getByRole('button', { name: '다시 시도' })

describe('대기실 (/setup)', () => {
  beforeEach(() => {
    signInAsUser()
    installSpeechRecognition()
    // 시작한 뒤 면접 화면이 여는 세션 상세
    server.use(
      http.get(url('/api/v1/interviews/sessions/42'), () =>
        HttpResponse.json(
          sessionDetail({
            status: 'IN_PROGRESS',
            finishedAt: null,
            answerRemainingSec: 90,
            qaLogs: [
              {
                ...sessionResponse.question,
                answerText: null,
                answerTimeSec: 0,
                analysisStatus: 'PENDING',
                score: null,
                aiFeedback: null,
              },
            ],
          }),
        ),
      ),
    )
  })

  it('음성 인식 미지원 브라우저면 일반 사용자는 시작할 수 없고 Chrome을 안내한다', async () => {
    uninstallSpeechRecognition()
    installMediaDevices(vi.fn().mockResolvedValue(createFakeStream()))
    renderSetup()
    expect(await screen.findByText('음성 인식을 지원하지 않는 브라우저입니다')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: /정보통신/ }))
    await screen.findByText(/막대가 움직이면 정상/)
    expect(startButton()).toBeDisabled()
    expect(startButton()).toHaveAccessibleDescription(/최신 Chrome/)
  })

  it('음성 인식 미지원 브라우저여도 관리자는 시작할 수 있다', async () => {
    uninstallSpeechRecognition()
    signInAsUser('ROLE_ADMIN')
    installMediaDevices(vi.fn().mockResolvedValue(createFakeStream()))
    renderSetup()
    await userEvent.click(await screen.findByRole('radio', { name: /정보통신/ }))
    await waitFor(() => expect(startButton()).toBeEnabled())
    expect(screen.queryByText('음성 인식을 지원하지 않는 브라우저입니다')).not.toBeInTheDocument()
  })

  it('직군 7개를 선택지로 보여준다', async () => {
    installMediaDevices(vi.fn().mockResolvedValue(createFakeStream()))
    renderSetup()
    const group = await screen.findByRole('radiogroup', { name: '희망 직무' })
    expect(group.querySelectorAll('[role="radio"]')).toHaveLength(7)
  })

  it('권한이 거부되면 경고 배너를 보여주고 시작 버튼이 비활성이다', async () => {
    installMediaDevices(vi.fn().mockRejectedValue(domError('NotAllowedError')))
    renderSetup()
    expect(await screen.findByText('카메라·마이크 권한이 차단되었습니다')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: /정보통신/ }))
    expect(startButton()).toBeDisabled()
  })

  it('장치 없음이면 안내를 보여주고 시작할 수 없다', async () => {
    installMediaDevices(vi.fn().mockRejectedValue(domError('NotFoundError')))
    renderSetup()
    expect(await screen.findByText('장치를 찾을 수 없습니다')).toBeInTheDocument()
    expect(startButton()).toBeDisabled()
  })

  it('다른 앱이 장치를 사용 중이면 안내를 보여준다', async () => {
    installMediaDevices(vi.fn().mockRejectedValue(domError('NotReadableError')))
    renderSetup()
    expect(await screen.findByText('장치를 사용 중입니다')).toBeInTheDocument()
  })

  it('getUserMedia 미지원이면 브라우저 안내를 보여준다', async () => {
    installMediaDevices(undefined)
    renderSetup()
    expect(await screen.findByText('지원하지 않는 브라우저입니다')).toBeInTheDocument()
    expect(startButton()).toBeDisabled()
  })

  it('권한 거부 후 [다시 시도]로 허용되면 점검을 통과한다', async () => {
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(domError('NotAllowedError'))
      .mockResolvedValue(createFakeStream())
    installMediaDevices(getUserMedia)
    renderSetup()
    await screen.findByText('카메라·마이크 권한이 차단되었습니다')
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    await waitFor(() => expect(screen.queryByText('카메라·마이크 권한이 차단되었습니다')).not.toBeInTheDocument())
    expect(getUserMedia).toHaveBeenCalledTimes(2)
  })

  it('장치가 준비돼도 직군을 고르기 전에는 시작 버튼이 비활성이다', async () => {
    installMediaDevices(vi.fn().mockResolvedValue(createFakeStream()))
    renderSetup()
    await screen.findByRole('radiogroup', { name: '희망 직무' })
    await waitFor(() => expect(screen.getByText(/막대가 움직이면 정상/)).toBeInTheDocument())
    expect(startButton()).toBeDisabled()
    expect(screen.getByText('희망 직무를 선택해 주세요.')).toBeInTheDocument()
  })

  it('카메라 없이 마이크만 있으면 시작할 수 없다', async () => {
    installMediaDevices(vi.fn().mockResolvedValue(createFakeStream(['audio'])))
    renderSetup()
    await screen.findByText('카메라를 사용할 수 없습니다')
    await userEvent.click(screen.getByRole('radio', { name: /정보통신/ }))
    expect(startButton()).toBeDisabled()
  })

  it('장치 ready + 직군 선택이면 활성화되고, 시작하면 POST body·/interview/{id} 이동', async () => {
    installMediaDevices(vi.fn().mockResolvedValue(createFakeStream()))
    let body: unknown
    let auth: string | null = null
    server.use(
      http.post(url('/api/v1/interviews/sessions'), async ({ request }) => {
        body = await request.json()
        auth = request.headers.get('Authorization')
        return HttpResponse.json(sessionResponse, { status: 201 })
      }),
    )
    const router = renderSetup()
    await userEvent.click(await screen.findByRole('radio', { name: /정보통신/ }))
    await userEvent.click(screen.getByRole('radio', { name: /경력/ }))
    await waitFor(() => expect(startButton()).toBeEnabled())
    await userEvent.click(startButton())

    await waitFor(() => expect(router.state.location.pathname).toBe('/interview/42'))
    expect(body).toEqual({ occupation: 'ICT', experience: 'EXPERIENCED' })
    expect(auth).toBe('Bearer access-1')
    // 면접 화면: 첫 질문과 maxQuestions 기준 진행 표시
    expect(await screen.findByText('자기소개를 해주세요.')).toBeInTheDocument()
    expect(
      screen.getByText((_, el) => el?.tagName === 'SPAN' && el.textContent?.replace(/\s+/g, '') === 'Q1/5'),
    ).toBeInTheDocument()
  })

  it('면접 화면으로 이동하면 대기실의 카메라·마이크 트랙을 정지한다', async () => {
    const stream = createFakeStream()
    installMediaDevices(vi.fn().mockResolvedValue(stream))
    server.use(http.post(url('/api/v1/interviews/sessions'), () => HttpResponse.json(sessionResponse, { status: 201 })))
    const router = renderSetup()
    await userEvent.click(await screen.findByRole('radio', { name: /정보통신/ }))
    await waitFor(() => expect(startButton()).toBeEnabled())
    await userEvent.click(startButton())
    await screen.findByText('자기소개를 해주세요.')
    for (const track of stream.tracks) expect(track.stop).toHaveBeenCalled()
    expect(router.state.location.pathname).toBe('/interview/42')
  })

  it.each([
    [503, 'AI_WORKER_UNAVAILABLE'],
    [504, 'AI_WORKER_TIMEOUT'],
  ] as const)('%i이면 재시도 안내를 보여주고 요청은 한 번만 보낸다 (자동 재시도 없음)', async (status, code) => {
    installMediaDevices(vi.fn().mockResolvedValue(createFakeStream()))
    let calls = 0
    server.use(
      http.post(url('/api/v1/interviews/sessions'), () => {
        calls++
        return errorResponse(status, code, 'AI Worker 오류')
      }),
    )
    const router = renderSetup()
    await userEvent.click(await screen.findByRole('radio', { name: /정보통신/ }))
    await waitFor(() => expect(startButton()).toBeEnabled())
    await userEvent.click(startButton())

    expect(await screen.findByText('면접을 시작하지 못했습니다')).toBeInTheDocument()
    expect(screen.getByText('AI 면접관을 준비하지 못했습니다. 잠시 후 다시 시도해 주세요.')).toBeInTheDocument()
    expect(screen.getByText(/문의 코드: trace-from-server/)).toBeInTheDocument()
    expect(calls).toBe(1)
    expect(router.state.location.pathname).toBe('/setup')

    // 사용자가 [다시 시도]를 눌러야만 다시 요청한다
    expect(retryStartButton()).toBeEnabled()
  })

  it('503 뒤 [다시 시도]로 성공하면 이동한다', async () => {
    installMediaDevices(vi.fn().mockResolvedValue(createFakeStream()))
    let calls = 0
    server.use(
      http.post(url('/api/v1/interviews/sessions'), () => {
        calls++
        return calls === 1
          ? errorResponse(503, 'AI_WORKER_UNAVAILABLE')
          : HttpResponse.json(sessionResponse, { status: 201 })
      }),
    )
    const router = renderSetup()
    await userEvent.click(await screen.findByRole('radio', { name: /정보통신/ }))
    await waitFor(() => expect(startButton()).toBeEnabled())
    await userEvent.click(startButton())
    await screen.findByText('면접을 시작하지 못했습니다')
    await userEvent.click(retryStartButton())
    await waitFor(() => expect(router.state.location.pathname).toBe('/interview/42'))
    expect(calls).toBe(2)
  })
})
