import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadSessionHandoff, saveSessionHandoff } from '@/api/session-handoff'
import type { CreateSessionResponse, Question, SubmitAnswerRequest } from '@/api/types'
import { routes } from '@/routes'
import { ANSWER_TIME_LIMIT_SEC, SILENCE_TIMEOUT_SEC } from '@/lib/interview-config'
import { createFakeStream, deferred, domError, endTrack, installMediaDevices } from '@/test/media'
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
import {
  FakeSpeechRecognition,
  installSpeechRecognition,
  latestRecognition,
  uninstallSpeechRecognition,
} from '@/test/speech'

const SESSION_PATH = `/api/v1/interviews/sessions/${sessionResponse.sessionId}`

const followUp: Question = {
  qaLogId: 101,
  step: 2,
  questionType: 'FOLLOW_UP',
  questionText: '그때 병목은 무엇이었나요?',
}

function renderInterview(session: CreateSessionResponse = sessionResponse) {
  saveSessionHandoff(session)
  const router = createMemoryRouter(routes, { initialEntries: [`/interview/${session.sessionId}`] })
  render(<RouterProvider router={router} />)
  return router
}

/** 요청 순서와 답변 본문을 기록하는 핸들러 */
function mockLoop(options: { next?: Question } = {}) {
  const calls: string[] = []
  const answers: SubmitAnswerRequest[] = []
  server.use(
    http.post(url(`${SESSION_PATH}/answers`), async ({ request }) => {
      answers.push((await request.json()) as SubmitAnswerRequest)
      calls.push('answer')
      return new HttpResponse(null, { status: 202 })
    }),
    http.post(url(`${SESSION_PATH}/questions/next`), () => {
      calls.push('next')
      return HttpResponse.json(options.next ?? followUp)
    }),
    http.post(url(`${SESSION_PATH}/finish`), () => {
      calls.push('finish')
      return HttpResponse.json({ sessionId: sessionResponse.sessionId, status: 'ANALYZING' }, { status: 202 })
    }),
    // 종료 뒤 이동한 리포트 화면의 세션 상태 조회
    http.get(url(SESSION_PATH), () => HttpResponse.json(sessionDetail({ status: 'ANALYZING' }))),
  )
  return { calls, answers }
}

/** 첫 질문이 보이고 effect(음성 인식 시작)까지 끝날 때까지 기다린다 */
async function findFirstQuestion() {
  const question = await screen.findByText('자기소개를 해주세요.')
  await act(async () => {})
  return question
}

/** 화면에 표시된 남은 시간(초) */
function remainingSec() {
  return Number(/남은 시간 (\d+)초/.exec(screen.getByLabelText(/^남은 시간/).getAttribute('aria-label')!)![1])
}

async function advance(ms: number) {
  await act(() => vi.advanceTimersByTimeAsync(ms))
}

describe('실시간 면접 (/interview/:sessionId)', () => {
  beforeEach(() => {
    signInAsUser()
    installMediaDevices(vi.fn().mockResolvedValue(createFakeStream()))
  })

  describe('음성 입력', () => {
    beforeEach(() => {
      installSpeechRecognition()
      vi.useFakeTimers({ shouldAdvanceTime: true })
    })

    it('첫 질문과 maxQuestions 진행 배지를 보여주고 ko-KR 연속 인식을 시작한다', async () => {
      renderInterview()
      expect(await findFirstQuestion()).toBeInTheDocument()
      expect(screen.getByLabelText('5문항 중 1번째')).toHaveTextContent('Q1 / 5')
      const recognition = latestRecognition()
      expect(recognition.lang).toBe('ko-KR')
      expect(recognition.continuous).toBe(true)
      expect(recognition.interimResults).toBe(true)
      expect(recognition.start).toHaveBeenCalled()
    })

    it('중간 결과를 자막으로 보여주고, 침묵이 이어지면 한 번만 자동 제출한 뒤 꼬리 질문으로 넘어간다', async () => {
      const { calls, answers } = mockLoop()
      renderInterview()
      await findFirstQuestion()
      const recognition = latestRecognition()

      act(() => recognition.emitResult([{ transcript: '저는 백엔드', isFinal: false }]))
      expect(screen.getByTestId('transcript')).toHaveTextContent('저는 백엔드')

      await advance(2000)
      act(() => recognition.emitResult([{ transcript: '저는 백엔드 개발자입니다', isFinal: true }]))
      // 새 결과가 오면 침묵 시간을 다시 센다
      await advance((SILENCE_TIMEOUT_SEC - 1) * 1000)
      expect(screen.getByText(/초 후 자동 제출/)).toBeInTheDocument()
      expect(calls).toEqual([])

      await advance(1000)
      expect(await screen.findByText('그때 병목은 무엇이었나요?')).toBeInTheDocument()
      expect(screen.getByText('꼬리 질문')).toBeInTheDocument()
      expect(screen.getByLabelText('5문항 중 2번째')).toBeInTheDocument()
      expect(calls).toEqual(['answer', 'next'])
      expect(answers).toEqual([
        { qaLogId: 100, answerText: '저는 백엔드 개발자입니다', answerTimeSec: 2 + SILENCE_TIMEOUT_SEC },
      ])
      // 새 질문에서는 자막이 비어 있다
      expect(screen.getByTestId('transcript')).toHaveTextContent('답변을 말씀해 주세요')
    })

    it('자동 제출 카운트다운을 취소하면 제출하지 않는다', async () => {
      const { calls } = mockLoop()
      renderInterview()
      await findFirstQuestion()
      act(() => latestRecognition().emitResult([{ transcript: '음', isFinal: true }]))
      await advance((SILENCE_TIMEOUT_SEC - 1) * 1000)
      await userEvent
        .setup({ advanceTimers: vi.advanceTimersByTime })
        .click(screen.getByRole('button', { name: /자동 제출 취소/ }))
      await advance(SILENCE_TIMEOUT_SEC * 1000)
      expect(calls).toEqual([])
    })

    it('말이 없으면 제한 시간 만료 시 빈 문자열을 제출한다', async () => {
      const { answers } = mockLoop()
      renderInterview()
      await findFirstQuestion()
      await advance(ANSWER_TIME_LIMIT_SEC * 1000)
      expect(await screen.findByText('그때 병목은 무엇이었나요?')).toBeInTheDocument()
      expect(answers).toEqual([{ qaLogId: 100, answerText: '', answerTimeSec: ANSWER_TIME_LIMIT_SEC }])
    })

    it('브라우저가 인식을 끝내면 답변 중에는 다시 시작한다', async () => {
      renderInterview()
      await findFirstQuestion()
      const recognition = latestRecognition()
      expect(recognition.start).toHaveBeenCalledTimes(1)
      act(() => recognition.emitEnd())
      await advance(300)
      expect(recognition.start).toHaveBeenCalledTimes(2)
    })

    it('마지막 문항은 답변 202를 받은 뒤 finish를 호출하고 리포트로 이동하며 인식·미디어를 정리한다', async () => {
      const last: CreateSessionResponse = { ...sessionResponse, maxQuestions: 1 }
      const answerGate = deferred<void>()
      const calls: string[] = []
      server.use(
        http.post(url(`${SESSION_PATH}/answers`), async () => {
          calls.push('answer:start')
          await answerGate.promise
          calls.push('answer:202')
          return new HttpResponse(null, { status: 202 })
        }),
        http.post(url(`${SESSION_PATH}/finish`), () => {
          calls.push('finish')
          return HttpResponse.json({ sessionId: 42, status: 'ANALYZING' }, { status: 202 })
        }),
        http.get(url(SESSION_PATH), () => HttpResponse.json(sessionDetail({ status: 'ANALYZING' }))),
      )
      const stream = createFakeStream()
      installMediaDevices(vi.fn().mockResolvedValue(stream))
      const router = renderInterview(last)
      await findFirstQuestion()
      expect(screen.getByLabelText('1문항 중 1번째')).toBeInTheDocument()
      const recognition = latestRecognition()

      act(() => recognition.emitResult([{ transcript: '마지막 답변', isFinal: true }]))
      await advance(SILENCE_TIMEOUT_SEC * 1000)
      await waitFor(() => expect(calls).toEqual(['answer:start']))
      expect(recognition.abort).toHaveBeenCalled()

      answerGate.resolve()
      await waitFor(() => expect(router.state.location.pathname).toBe('/report/42'))
      expect(calls).toEqual(['answer:start', 'answer:202', 'finish'])
      expect(loadSessionHandoff(42)).toBeNull()
      await waitFor(() => stream.tracks.forEach((track) => expect(track.stop).toHaveBeenCalled()))
    })

    it('말이 없어(no-speech) 여러 번 끊겨도 오류로 바꾸지 않고 계속 다시 시작한다', async () => {
      renderInterview()
      await findFirstQuestion()
      const recognition = latestRecognition()
      for (let i = 0; i < 8; i++) {
        act(() => {
          recognition.emitError('no-speech')
          recognition.emitEnd()
        })
        await advance(300)
      }
      expect(recognition.start).toHaveBeenCalledTimes(9)
      expect(screen.queryByLabelText('답변 직접 입력')).not.toBeInTheDocument()
    })

    it('관리자는 권한이 거부되면 텍스트 입력으로 전환하고 이미 인식한 내용을 이어받으며 타이머는 계속 흐른다', async () => {
      signInAsUser('ROLE_ADMIN')
      const { answers } = mockLoop()
      renderInterview()
      await findFirstQuestion()
      act(() => latestRecognition().emitResult([{ transcript: '말한 내용', isFinal: true }]))
      act(() => latestRecognition().emitError('not-allowed'))
      expect(await screen.findByText(/권한이 차단되었습니다\. 텍스트 직접 입력 모드로 전환/)).toBeInTheDocument()
      expect(screen.getByLabelText('답변 직접 입력')).toHaveValue('말한 내용')
      const before = remainingSec()
      await advance(5000)
      expect(remainingSec()).toBeLessThanOrEqual(before - 5)
      await userEvent
        .setup({ advanceTimers: vi.advanceTimersByTime })
        .click(screen.getByRole('button', { name: /답변 제출 후 다음 질문/ }))
      await screen.findByText('그때 병목은 무엇이었나요?')
      expect(answers[0]).toMatchObject({ answerText: '말한 내용' })
    })
  })

  describe('입력 방식 탭', () => {
    beforeEach(() => installSpeechRecognition())

    it('일반 사용자에게는 음성/텍스트 입력 탭을 보여주지 않는다', async () => {
      renderInterview()
      await findFirstQuestion()
      expect(screen.getByTestId('transcript')).toBeInTheDocument()
      expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    })

    it('관리자는 탭으로 텍스트 입력으로 바꿔 답변할 수 있다', async () => {
      signInAsUser('ROLE_ADMIN')
      const { answers } = mockLoop()
      renderInterview()
      await userEvent.click(await screen.findByRole('tab', { name: '텍스트 직접 입력' }))
      await userEvent.type(screen.getByLabelText('답변 직접 입력'), '관리자 답변')
      await userEvent.click(screen.getByRole('button', { name: /답변 제출 후 다음 질문/ }))
      await screen.findByText('그때 병목은 무엇이었나요?')
      expect(answers[0]).toMatchObject({ answerText: '관리자 답변' })
    })
  })

  describe('일반 사용자의 음성 인식이 막혔을 때', () => {
    beforeEach(() => {
      installSpeechRecognition()
      vi.useFakeTimers({ shouldAdvanceTime: true })
    })
    const setupUser = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    it.each([
      ['not-allowed', /권한이 차단되었습니다/],
      ['audio-capture', /마이크를 사용할 수 없습니다/],
      ['language-not-supported', /음성 인식을 계속할 수 없습니다/],
    ])(
      '%s이면 음성 화면을 유지하고 원인과 다시 연결 버튼, 시간이 계속 흐른다는 안내를 보여준다',
      async (error, message) => {
        renderInterview()
        await findFirstQuestion()
        act(() => latestRecognition().emitError(error))
        expect(screen.getByText(message)).not.toHaveTextContent('텍스트')
        expect(screen.getByText('답변 시간은 멈추지 않고 계속 흐릅니다.')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: '다시 연결' })).toBeInTheDocument()
        expect(screen.getByTestId('transcript')).toBeInTheDocument()
        expect(screen.queryByLabelText('답변 직접 입력')).not.toBeInTheDocument()
      },
    )

    it('시간은 흐르고 무음 자동 제출만 멈추며, 다시 연결해 인식이 시작되면 인식한 내용을 이어 간다', async () => {
      const { calls, answers } = mockLoop()
      const user = setupUser()
      renderInterview()
      await findFirstQuestion()
      const blocked = latestRecognition()
      act(() => blocked.emitResult([{ transcript: '확정된 말', isFinal: true }]))
      act(() => blocked.emitResult([{ transcript: '확정 전 말', isFinal: false }]))
      act(() => {
        blocked.emitError('not-allowed')
        blocked.emitEnd()
      })
      const left = remainingSec()
      await advance((SILENCE_TIMEOUT_SEC + 2) * 1000)
      expect(remainingSec()).toBeLessThanOrEqual(left - SILENCE_TIMEOUT_SEC - 2)
      expect(calls).toEqual([])
      expect(screen.getByTestId('transcript')).toHaveTextContent('확정된 말 확정 전 말')

      // 권한 팝업이 떠 있는 동안(start 했지만 onstart 전)에도 시간은 흐르고 무음 자동 제출은 멈춰 있다
      FakeSpeechRecognition.holdStart = true
      await user.click(screen.getByRole('button', { name: '다시 연결' }))
      const resumed = latestRecognition()
      expect(resumed).not.toBe(blocked)
      const waiting = remainingSec()
      await advance((SILENCE_TIMEOUT_SEC + 2) * 1000)
      expect(remainingSec()).toBeLessThanOrEqual(waiting - SILENCE_TIMEOUT_SEC - 2)
      expect(calls).toEqual([])

      act(() => resumed.onstart?.())
      act(() => resumed.emitResult([{ transcript: '이어서 한 말', isFinal: true }]))
      expect(screen.getByTestId('transcript')).toHaveTextContent('확정된 말 확정 전 말 이어서 한 말')
      await advance(SILENCE_TIMEOUT_SEC * 1000)
      await screen.findByText('그때 병목은 무엇이었나요?')
      expect(answers[0]).toMatchObject({ answerText: '확정된 말 확정 전 말 이어서 한 말' })
    })

    it('막힌 채로 제한 시간이 끝나면 인식한 내용을 자동 제출한다', async () => {
      const { answers } = mockLoop()
      renderInterview()
      await findFirstQuestion()
      act(() => latestRecognition().emitResult([{ transcript: '말한 내용', isFinal: true }]))
      act(() => latestRecognition().emitError('not-allowed'))
      await advance(ANSWER_TIME_LIMIT_SEC * 1000)
      await screen.findByText('그때 병목은 무엇이었나요?')
      expect(answers).toEqual([{ qaLogId: 100, answerText: '말한 내용', answerTimeSec: ANSWER_TIME_LIMIT_SEC }])
    })

    it('막힌 동안에도 인식한 내용을 제출할 수 있고, 다음 문항에서 비어 있으면 확인창을 띄운다', async () => {
      const { answers } = mockLoop()
      const user = setupUser()
      renderInterview()
      await findFirstQuestion()
      act(() => latestRecognition().emitResult([{ transcript: '말한 내용', isFinal: true }]))
      act(() => latestRecognition().emitError('not-allowed'))
      await user.click(screen.getByRole('button', { name: /답변 제출 후 다음 질문/ }))
      await screen.findByText('그때 병목은 무엇이었나요?')
      expect(answers[0]).toMatchObject({ answerText: '말한 내용' })

      await user.click(screen.getByRole('button', { name: /답변 제출 후 다음 질문/ }))
      expect(screen.getByRole('alertdialog', { name: '답변 없이 넘어갈까요?' })).toBeInTheDocument()
    })

    it('막힌 동안 면접을 종료하면 인식한 내용을 제출한 뒤 끝낸다', async () => {
      const { calls, answers } = mockLoop()
      const user = setupUser()
      const router = renderInterview()
      await findFirstQuestion()
      act(() => latestRecognition().emitResult([{ transcript: '말한 내용', isFinal: true }]))
      act(() => latestRecognition().emitError('audio-capture'))
      await user.click(screen.getByRole('button', { name: '면접 종료' }))
      await user.click(screen.getByRole('button', { name: '종료하기' }))
      await waitFor(() => expect(router.state.location.pathname).toBe('/report/42'))
      expect(calls).toEqual(['answer', 'finish'])
      expect(answers[0]).toMatchObject({ answerText: '말한 내용' })
    })

    it('미지원 브라우저면 다시 연결 버튼 없이 Chrome을 안내하고 시간은 계속 흐른다', async () => {
      uninstallSpeechRecognition()
      renderInterview()
      expect(await screen.findByText(/최신 Chrome 브라우저를 이용해 주세요/)).not.toHaveTextContent('텍스트')
      expect(screen.queryByRole('button', { name: '다시 연결' })).not.toBeInTheDocument()
      expect(screen.queryByLabelText('답변 직접 입력')).not.toBeInTheDocument()
      await advance(5000)
      expect(remainingSec()).toBeLessThanOrEqual(ANSWER_TIME_LIMIT_SEC - 5)
      expect(screen.getByRole('button', { name: /답변 제출 후 다음 질문/ })).toBeEnabled()
      expect(screen.getByRole('button', { name: '면접 종료' })).toBeEnabled()
    })
  })

  describe('카메라·마이크가 끊겼을 때', () => {
    beforeEach(() => {
      installSpeechRecognition()
      vi.useFakeTimers({ shouldAdvanceTime: true })
    })
    const setupUser = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const cameraPreview = () => screen.queryByLabelText('내 카메라 미리보기')

    it('처음 권한을 요청하는 동안에는 배너를 띄우지 않는다', async () => {
      installMediaDevices(vi.fn().mockReturnValue(deferred<MediaStream>().promise))
      renderInterview()
      await findFirstQuestion()
      expect(screen.queryByRole('button', { name: '다시 연결' })).not.toBeInTheDocument()
    })

    it.each(['ROLE_USER', 'ROLE_ADMIN'] as const)(
      '%s: 카메라만 끊기면 시간은 흐르고, 다시 연결해도 음성 인식이 끊기지 않는다',
      async (role) => {
        signInAsUser(role)
        const stream = createFakeStream()
        installMediaDevices(
          vi
            .fn()
            .mockResolvedValueOnce(stream)
            .mockResolvedValueOnce(createFakeStream(['video'])),
        )
        const user = setupUser()
        renderInterview()
        await findFirstQuestion()
        await waitFor(() => expect(cameraPreview()).toBeInTheDocument())
        const recognition = latestRecognition()
        act(() => recognition.emitResult([{ transcript: '말하는 중', isFinal: false }]))
        act(() => endTrack(stream, 'video'))
        expect(screen.getByText(/^카메라 연결이 끊어졌습니다/)).toBeInTheDocument()
        expect(cameraPreview()).not.toBeInTheDocument()
        expect(screen.getByText('마이크 연결됨')).toBeInTheDocument()
        const left = remainingSec()
        await advance(3000)
        expect(remainingSec()).toBeLessThanOrEqual(left - 3)

        await user.click(screen.getByRole('button', { name: '다시 연결' }))
        await waitFor(() => expect(cameraPreview()).toBeInTheDocument())
        expect(screen.queryByRole('button', { name: '다시 연결' })).not.toBeInTheDocument()
        expect(latestRecognition()).toBe(recognition)
        expect(recognition.abort).not.toHaveBeenCalled()
        expect(screen.getByTestId('transcript')).toHaveTextContent('말하는 중')
      },
    )

    it('카메라·마이크·음성 인식이 모두 끊겨도 버튼은 하나이고, 한 번 누르면 모두 돌아온다', async () => {
      const stream = createFakeStream()
      installMediaDevices(vi.fn().mockResolvedValueOnce(stream).mockResolvedValueOnce(createFakeStream()))
      const user = setupUser()
      renderInterview()
      await findFirstQuestion()
      await waitFor(() => expect(cameraPreview()).toBeInTheDocument())
      const blocked = latestRecognition()
      act(() => blocked.emitResult([{ transcript: '끊기기 전 말', isFinal: true }]))
      act(() => {
        endTrack(stream, 'video')
        endTrack(stream, 'audio')
        blocked.emitError('audio-capture')
      })
      expect(screen.getByText(/^카메라와 마이크 연결이 끊어졌습니다/)).toBeInTheDocument()
      expect(screen.getByText(/^음성 인식에 마이크를 사용할 수 없습니다/)).toBeInTheDocument()
      expect(screen.getByText('마이크 연결 안 됨')).toBeInTheDocument()
      const left = remainingSec()
      await advance(3000)
      expect(remainingSec()).toBeLessThanOrEqual(left - 3)

      await user.click(screen.getByRole('button', { name: '다시 연결' }))
      await waitFor(() => expect(cameraPreview()).toBeInTheDocument())
      expect(screen.getByText('마이크 연결됨')).toBeInTheDocument()
      expect(latestRecognition()).not.toBe(blocked)
      expect(screen.getByText(/듣는 중/)).toBeInTheDocument()
      expect(screen.getByTestId('transcript')).toHaveTextContent('끊기기 전 말')
      expect(screen.queryByRole('button', { name: '다시 연결' })).not.toBeInTheDocument()
    })

    it.each([
      ['NotAllowedError', /^카메라와 마이크 권한이 차단되었습니다/],
      ['NotFoundError', /^카메라와 마이크를 찾을 수 없습니다/],
      ['NotReadableError', /^다른 프로그램이 카메라와 마이크를 사용 중입니다/],
      ['SomethingElse', /^카메라와 마이크를 시작하지 못했습니다/],
    ])('처음부터 스트림을 얻지 못하면(%s) 원인과 다시 연결 버튼을 보여준다', async (name, message) => {
      installMediaDevices(vi.fn().mockRejectedValue(domError(name)))
      renderInterview()
      expect(await screen.findByText(message)).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: '다시 연결' })).toHaveLength(1)
    })
  })

  describe('확인창이 떠 있는 동안 (음성 입력)', () => {
    beforeEach(() => {
      installSpeechRecognition()
      vi.useFakeTimers({ shouldAdvanceTime: true })
    })
    const setupUser = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    it('침묵 자동 제출은 멈추고, 닫으면 처음부터 다시 센다', async () => {
      const { calls } = mockLoop()
      const user = setupUser()
      renderInterview()
      await findFirstQuestion()
      act(() => latestRecognition().emitResult([{ transcript: '답변', isFinal: true }]))
      await advance((SILENCE_TIMEOUT_SEC - 1) * 1000)
      expect(screen.getByText(/초 후 자동 제출/)).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: '면접 종료' }))
      await advance(SILENCE_TIMEOUT_SEC * 2 * 1000)
      expect(calls).toEqual([])

      await user.click(screen.getByRole('button', { name: '취소' }))
      // 멈추기 전 카운트다운이 남아 보이지 않는다
      expect(screen.queryByText(/초 후 자동 제출/)).not.toBeInTheDocument()
      await advance((SILENCE_TIMEOUT_SEC - 1) * 1000)
      expect(calls).toEqual([])
      await advance(1500)
      await waitFor(() => expect(calls).toEqual(['answer', 'next']))
    })

    it('빈 답변 확인창은 시간이 만료되면 닫히고 다음 문항에 적용되지 않는다', async () => {
      const { answers } = mockLoop()
      const user = setupUser()
      renderInterview()
      await findFirstQuestion()
      await user.click(screen.getByRole('button', { name: /답변 제출 후 다음 질문/ }))
      expect(screen.getByRole('alertdialog', { name: '답변 없이 넘어갈까요?' })).toBeInTheDocument()

      await advance(ANSWER_TIME_LIMIT_SEC * 1000)
      expect(await screen.findByText('그때 병목은 무엇이었나요?')).toBeInTheDocument()
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
      await advance(2000)
      expect(answers).toEqual([{ qaLogId: 100, answerText: '', answerTimeSec: ANSWER_TIME_LIMIT_SEC }])
    })

    it('빈 답변 확인창이 뜬 동안 인식된 말이 있으면 확인할 때 그 답변을 제출한다', async () => {
      const { answers } = mockLoop()
      const user = setupUser()
      renderInterview()
      await findFirstQuestion()
      await user.click(screen.getByRole('button', { name: /답변 제출 후 다음 질문/ }))
      act(() => latestRecognition().emitResult([{ transcript: '늦게 인식된 답변', isFinal: false }]))
      await user.click(screen.getByRole('button', { name: '넘어가기' }))
      await waitFor(() => expect(answers).toHaveLength(1))
      expect(answers[0]).toMatchObject({ qaLogId: 100, answerText: '늦게 인식된 답변' })
    })

    it('종료 확인창은 만료돼도 열려 있고, 다음 질문을 불러오는 동안에는 확인할 수 없다', async () => {
      const { calls, answers } = mockLoop()
      const nextGate = deferred<void>()
      server.use(
        http.post(url(`${SESSION_PATH}/questions/next`), async () => {
          calls.push('next')
          await nextGate.promise
          return HttpResponse.json(followUp)
        }),
      )
      const user = setupUser()
      const router = renderInterview()
      await findFirstQuestion()
      const firstRecognition = latestRecognition()
      await user.click(screen.getByRole('button', { name: '면접 종료' }))
      await advance(ANSWER_TIME_LIMIT_SEC * 1000)
      await waitFor(() => expect(calls).toEqual(['answer', 'next']))

      const confirm = screen.getByRole('button', { name: '종료하기' })
      expect(confirm).toHaveAttribute('aria-disabled', 'true')
      expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription('다음 질문 생성 중...')

      nextGate.resolve()
      await waitFor(() => expect(confirm).not.toHaveAttribute('aria-disabled', 'true'))
      await waitFor(() => expect(latestRecognition()).not.toBe(firstRecognition))
      act(() => latestRecognition().emitResult([{ transcript: '두 번째 답변', isFinal: true }]))
      await user.click(confirm)
      await waitFor(() => expect(router.state.location.pathname).toBe('/report/42'))
      expect(calls).toEqual(['answer', 'next', 'answer', 'finish'])
      expect(answers[1]).toMatchObject({ qaLogId: 101, answerText: '두 번째 답변' })
    })
  })

  describe('텍스트 입력(관리자)과 오류', () => {
    // SpeechRecognition을 설치하지 않는다 (미지원 브라우저). 관리자는 텍스트 입력으로 자동 전환된다
    beforeEach(() => signInAsUser('ROLE_ADMIN'))

    it('미지원 브라우저면 안내와 함께 텍스트로 입력해 수동 제출한다', async () => {
      const { answers } = mockLoop()
      renderInterview()
      expect(await screen.findByText(/음성 인식\(Web Speech API\)을 지원하지 않습니다/)).toBeInTheDocument()
      await userEvent.type(screen.getByLabelText('답변 직접 입력'), '텍스트 답변입니다')
      await userEvent.click(screen.getByRole('button', { name: /답변 제출 후 다음 질문/ }))
      expect(await screen.findByText('그때 병목은 무엇이었나요?')).toBeInTheDocument()
      expect(answers).toHaveLength(1)
      expect(answers[0]).toMatchObject({ qaLogId: 100, answerText: '텍스트 답변입니다' })
    })

    it('다음 질문이 503이면 재시도 안내를 보여주고, 다시 시도하면 답변은 다시 보내지 않는다', async () => {
      const { calls } = mockLoop()
      let nextCount = 0
      server.use(
        http.post(url(`${SESSION_PATH}/questions/next`), () => {
          calls.push('next')
          nextCount += 1
          return nextCount === 1
            ? errorResponse(503, 'AI_WORKER_UNAVAILABLE', 'AI 면접관에 연결할 수 없습니다.')
            : HttpResponse.json(followUp)
        }),
      )
      renderInterview()
      await userEvent.type(await screen.findByLabelText('답변 직접 입력'), '답변')
      await userEvent.click(screen.getByRole('button', { name: /답변 제출 후 다음 질문/ }))

      expect(await screen.findByText('다음 질문을 불러오지 못했습니다')).toBeInTheDocument()
      expect(screen.getByText(/AI 면접관에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요./)).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: '다시 시도' }))
      expect(await screen.findByText('그때 병목은 무엇이었나요?')).toBeInTheDocument()
      expect(calls).toEqual(['answer', 'next', 'next'])
    })

    it('제출이 실패하면 같은 답변으로 재시도하고, 이미 저장됐으면(409 ANSWER_ALREADY_SUBMITTED) 다음으로 진행한다', async () => {
      const answers: SubmitAnswerRequest[] = []
      mockLoop()
      server.use(
        http.post(url(`${SESSION_PATH}/answers`), async ({ request }) => {
          answers.push((await request.json()) as SubmitAnswerRequest)
          return answers.length === 1
            ? HttpResponse.error()
            : errorResponse(409, 'ANSWER_ALREADY_SUBMITTED', '이미 답변한 문항입니다.')
        }),
      )
      renderInterview()
      await userEvent.type(await screen.findByLabelText('답변 직접 입력'), '첫 답변')
      const submit = screen.getByRole('button', { name: /답변 제출 후 다음 질문/ })
      await userEvent.click(submit)
      expect(await screen.findByText('답변을 제출하지 못했습니다')).toBeInTheDocument()
      // 실패 중에는 답변을 다시 입력·제출할 수 없다
      expect(screen.getByRole('button', { name: /답변 제출 후 다음 질문/ })).toBeDisabled()

      await userEvent.click(screen.getByRole('button', { name: '다시 시도' }))
      expect(await screen.findByText('그때 병목은 무엇이었나요?')).toBeInTheDocument()
      expect(answers).toHaveLength(2)
      expect(answers[1]).toEqual(answers[0])
    })

    it('409 INVALID_SESSION_STATUS면 세션을 다시 조회해 종료된 면접이면 리포트로 안내한다', async () => {
      server.use(
        http.post(url(`${SESSION_PATH}/answers`), () =>
          errorResponse(409, 'INVALID_SESSION_STATUS', '현재 세션 상태에서 처리할 수 없는 요청입니다.'),
        ),
        http.get(url(SESSION_PATH), () =>
          HttpResponse.json({
            sessionId: 42,
            occupation: 'ICT',
            experience: 'NEW',
            status: 'ANALYZING',
            createdAt: '2026-12-11T10:00:00',
            finishedAt: '2026-12-11T10:10:00',
            completedAt: null,
            qaLogs: [],
          }),
        ),
      )
      const router = renderInterview()
      await userEvent.type(await screen.findByLabelText('답변 직접 입력'), '답변')
      await userEvent.click(screen.getByRole('button', { name: /답변 제출 후 다음 질문/ }))
      expect(await screen.findByText('이미 종료된 면접입니다')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: '리포트 보기' }))
      await waitFor(() => expect(router.state.location.pathname).toBe('/report/42'))
    })

    it('입력한 답변이 있을 때 면접 종료를 누르면 답변 202 후 finish한다', async () => {
      const { calls, answers } = mockLoop()
      const router = renderInterview()
      await userEvent.type(await screen.findByLabelText('답변 직접 입력'), '종료 전 답변')
      await userEvent.click(screen.getByRole('button', { name: '면접 종료' }))
      await userEvent.click(screen.getByRole('button', { name: '종료하기' }))
      await waitFor(() => expect(router.state.location.pathname).toBe('/report/42'))
      expect(calls).toEqual(['answer', 'finish'])
      expect(answers[0]).toMatchObject({ answerText: '종료 전 답변' })
    })

    it('면접 종료를 취소하면(Esc 포함) 종료하지 않고 입력하던 답변이 남는다', async () => {
      const { calls } = mockLoop()
      renderInterview()
      await userEvent.type(await screen.findByLabelText('답변 직접 입력'), '쓰던 답변')
      const finishButton = screen.getByRole('button', { name: '면접 종료' })

      await userEvent.click(finishButton)
      const dialog = screen.getByRole('alertdialog', { name: '면접을 종료할까요?' })
      expect(dialog).toHaveAccessibleDescription(/이어서 진행할 수 없습니다/)
      await userEvent.click(screen.getByRole('button', { name: '취소' }))
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
      await waitFor(() => expect(finishButton).toHaveFocus())

      await userEvent.click(finishButton)
      await userEvent.keyboard('{Escape}')
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())

      expect(calls).toEqual([])
      expect(screen.getByLabelText('답변 직접 입력')).toHaveValue('쓰던 답변')
      expect(screen.getByLabelText('답변 직접 입력')).toBeEnabled()
    })

    it('답변이 없어도 확인하면 바로 종료하고, 리포트 화면은 답변이 없어 종료됨을 보여준다', async () => {
      const { calls } = mockLoop()
      server.use(
        http.post(url(`${SESSION_PATH}/finish`), () => {
          calls.push('finish')
          return HttpResponse.json({ sessionId: 42, status: 'NO_ANSWER' }, { status: 202 })
        }),
        http.get(url(SESSION_PATH), () => HttpResponse.json(sessionDetail({ status: 'NO_ANSWER' }))),
      )
      const router = renderInterview()
      await screen.findByLabelText('답변 직접 입력')
      await userEvent.click(screen.getByRole('button', { name: '면접 종료' }))
      await userEvent.click(screen.getByRole('button', { name: '종료하기' }))
      expect(await screen.findByRole('heading', { name: '답변이 없어 종료됨' })).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/report/42')
      expect(calls).toEqual(['finish'])
    })

    it('종료 요청이 실패하면 다시 시도하거나 답변으로 돌아갈 수 있다', async () => {
      server.use(
        http.post(url(`${SESSION_PATH}/finish`), () => errorResponse(500, 'INTERNAL_ERROR', '서버 오류입니다.')),
      )
      renderInterview()
      await screen.findByLabelText('답변 직접 입력')
      await userEvent.click(screen.getByRole('button', { name: '면접 종료' }))
      await userEvent.click(screen.getByRole('button', { name: '종료하기' }))
      expect(await screen.findByText('면접을 종료하지 못했습니다')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: '답변 계속하기' }))
      expect(screen.getByLabelText('답변 직접 입력')).toBeEnabled()
    })

    it('답변이 공백뿐일 때 제출하면 묻고, 취소하면 그대로, 확인하면 빈 답변을 제출한다', async () => {
      const { calls, answers } = mockLoop()
      renderInterview()
      await userEvent.type(await screen.findByLabelText('답변 직접 입력'), '  ')
      const submit = screen.getByRole('button', { name: /답변 제출 후 다음 질문/ })
      await userEvent.click(submit)
      expect(screen.getByRole('alertdialog', { name: '답변 없이 넘어갈까요?' })).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: '취소' }))
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
      expect(calls).toEqual([])

      await userEvent.click(submit)
      await userEvent.click(screen.getByRole('button', { name: '넘어가기' }))
      expect(await screen.findByText('그때 병목은 무엇이었나요?')).toBeInTheDocument()
      expect(calls).toEqual(['answer', 'next'])
      expect(answers[0]).toMatchObject({ qaLogId: 100, answerText: '' })
    })

    it('이미 NO_ANSWER로 끝난 세션이면 리포트가 없다고 안내하고 이력으로 보낸다', async () => {
      mockLoop()
      server.use(
        http.post(url(`${SESSION_PATH}/answers`), () =>
          errorResponse(409, 'INVALID_SESSION_STATUS', '현재 세션 상태에서 처리할 수 없는 요청입니다.'),
        ),
        http.get(url(SESSION_PATH), () => HttpResponse.json(sessionDetail({ status: 'NO_ANSWER' }))),
      )
      renderInterview()
      await userEvent.type(await screen.findByLabelText('답변 직접 입력'), '답변')
      await userEvent.click(screen.getByRole('button', { name: /답변 제출 후 다음 질문/ }))
      expect(await screen.findByText(/답변이 없어 종료된 면접입니다/)).toBeInTheDocument()
      expect(screen.queryByText(/분석 결과는 리포트에서/)).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: '면접 이력 보기' })).toBeInTheDocument()
    })

    it('다음 질문이 409 PREVIOUS_ANSWER_REQUIRED면 세션 상세의 미답변 문항으로 이어간다', async () => {
      mockLoop()
      server.use(
        http.post(url(`${SESSION_PATH}/questions/next`), () =>
          errorResponse(409, 'PREVIOUS_ANSWER_REQUIRED', '이전 질문에 답변한 뒤 다음 질문을 요청할 수 있습니다.'),
        ),
        http.get(url(SESSION_PATH), () =>
          HttpResponse.json({
            sessionId: 42,
            occupation: 'ICT',
            experience: 'NEW',
            status: 'IN_PROGRESS',
            createdAt: '2026-12-11T10:00:00',
            finishedAt: null,
            completedAt: null,
            qaLogs: [
              {
                ...sessionResponse.question,
                answerText: '답변',
                answerTimeSec: 10,
                analysisStatus: 'ANALYZING',
                score: null,
                aiFeedback: null,
              },
              {
                ...followUp,
                answerText: null,
                answerTimeSec: 0,
                analysisStatus: 'PENDING',
                score: null,
                aiFeedback: null,
              },
            ],
          }),
        ),
      )
      renderInterview()
      await userEvent.type(await screen.findByLabelText('답변 직접 입력'), '답변')
      await userEvent.click(screen.getByRole('button', { name: /답변 제출 후 다음 질문/ }))
      expect(await screen.findByText('그때 병목은 무엇이었나요?')).toBeInTheDocument()
      expect(loadSessionHandoff(42)?.question.qaLogId).toBe(101)
    })

    it('세션 생성 정보가 없으면 진행할 수 없다고 안내한다', async () => {
      const router = createMemoryRouter(routes, { initialEntries: ['/interview/7'] })
      render(<RouterProvider router={router} />)
      expect(await screen.findByText('면접 진행 정보를 찾을 수 없습니다')).toBeInTheDocument()
    })
  })
})
