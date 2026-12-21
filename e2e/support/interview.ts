// 대기실·면접 화면 공용 동작. AIS-26(SSE·리포트) 시나리오도 이 함수로 면접을 끝낸 뒤 이어 붙인다.
import { expect, type Page } from '@playwright/test'
import { SILENCE_TIMEOUT_SEC } from '../../src/lib/interview-config'
import { speak } from './fake-speech'
import { currentLlmMode, MODE_LIMITS } from './llm-mode'

/** AI Worker 질문 생성 대기 한도 (E2E_LLM_MODE별, support/llm-mode.ts) */
export const QUESTION_TIMEOUT_MS = MODE_LIMITS[currentLlmMode()].questionTimeoutMs

export type QuestionType = 'MAIN' | 'FOLLOW_UP'

export type Question = {
  qaLogId: number
  step: number
  questionType: QuestionType
  questionText: string
}

export type CreatedSession = {
  sessionId: number
  status: string
  maxQuestions: number
  question: Question
}

const SESSIONS_PATH = '/api/v1/interviews/sessions'

export function isCreateSession(url: string, method: string) {
  return method === 'POST' && new URL(url).pathname === SESSIONS_PATH
}

export function isSubmitAnswer(url: string, method: string) {
  return method === 'POST' && /\/api\/v1\/interviews\/sessions\/\d+\/answers$/.test(new URL(url).pathname)
}

export function isNextQuestion(url: string, method: string) {
  return method === 'POST' && /\/api\/v1\/interviews\/sessions\/\d+\/questions\/next$/.test(new URL(url).pathname)
}

export function isFinish(url: string, method: string) {
  return method === 'POST' && /\/api\/v1\/interviews\/sessions\/\d+\/finish$/.test(new URL(url).pathname)
}

/** 대기실 카메라 미리보기가 실제로 재생 중인지 (가짜 카메라 영상) */
export async function expectCameraPlaying(page: Page) {
  const video = page.getByRole('main').locator('video').first()
  await expect(video).toBeVisible()
  await expect
    .poll(
      () =>
        video.evaluate((v: HTMLVideoElement) => ({
          readyState: v.readyState,
          width: v.videoWidth,
          height: v.videoHeight,
          playing: !v.paused && !v.ended,
        })),
      { message: '카메라 영상이 재생되어야 한다' },
    )
    .toEqual(expect.objectContaining({ readyState: 4, playing: true }))
  const size = await video.evaluate((v: HTMLVideoElement) => ({ width: v.videoWidth, height: v.videoHeight }))
  expect(size.width).toBeGreaterThan(0)
  expect(size.height).toBeGreaterThan(0)
  return size
}

/** 직군·경력을 고르고 세션을 만든 뒤 /interview/:sessionId로 이동할 때까지 기다린다 */
export async function startInterview(
  page: Page,
  { occupation = '정보통신(IT)', experience = '신입' }: { occupation?: string; experience?: string } = {},
): Promise<CreatedSession> {
  await page.getByRole('radiogroup', { name: '희망 직무' }).getByRole('radio', { name: occupation }).click()
  await page.getByRole('radiogroup', { name: '경력 구분' }).getByRole('radio', { name: experience }).click()

  const start = page.getByRole('button', { name: '모의 면접 시작하기' })
  await expect(start).toBeEnabled()
  const created = page.waitForResponse((r) => isCreateSession(r.url(), r.request().method()), {
    timeout: QUESTION_TIMEOUT_MS,
  })
  await start.click()
  const response = await created
  expect(response.status(), '세션 생성은 201').toBe(201)
  const session = (await response.json()) as CreatedSession
  await page.waitForURL(`**/interview/${session.sessionId}`)
  return session
}

/** 면접 화면의 진행 표시 `Q{step} / {maxQuestions}` */
export function progressLabel(page: Page, step: number, maxQuestions: number) {
  return page.getByLabel(`${maxQuestions}문항 중 ${step}번째`)
}

/** 화면에 표시된 남은 답변 시간(초) */
export async function remainingSec(page: Page): Promise<number> {
  const label = await page.getByLabel(/^남은 시간 \d+초$/).getAttribute('aria-label')
  return Number(label?.match(/\d+/)?.[0])
}

/** 질문 카드 영역 */
export function questionArea(page: Page) {
  return page.getByRole('region', { name: '면접 질문과 답변' })
}

/** 질문이 화면에 표시됐는지 확인한다: 진행 수, 질문 텍스트, 유형 배지 */
export async function expectQuestionShown(page: Page, question: Question, maxQuestions: number) {
  await expect(progressLabel(page, question.step, maxQuestions)).toHaveText(`Q${question.step} / ${maxQuestions}`)
  const area = questionArea(page)
  // 질문 텍스트에 공백·줄바꿈이 섞일 수 있다(real 모드는 LLM 생성). 앞부분으로 찾는다
  const head = question.questionText.replace(/\s+/g, ' ').trim().slice(0, 20)
  await expect(area.getByText(head, { exact: false })).toBeVisible({
    timeout: QUESTION_TIMEOUT_MS,
  })
  if (question.questionType === 'FOLLOW_UP') {
    await expect(area.getByText('꼬리 질문', { exact: true })).toBeVisible()
  } else {
    await expect(area.getByText(`질문 ${question.step}`, { exact: true })).toBeVisible()
    await expect(area.getByText('꼬리 질문', { exact: true })).toHaveCount(0)
  }
}

const ANSWERS = [
  '저는 사용자 경험을 개선하기 위해 로그 데이터를 분석하고 팀원들과 협업해 문제를 해결했습니다',
  '장애가 발생했을 때 원인을 빠르게 찾기 위해 모니터링 지표와 로그를 함께 확인했습니다',
  '코드 리뷰에서 받은 의견을 정리해 팀 규칙으로 만들고 테스트를 추가했습니다',
  '일정이 촉박할 때는 우선순위를 다시 정하고 이해관계자와 범위를 조정했습니다',
  '새로운 기술을 배울 때는 작은 예제를 만들어 보고 문서로 정리해 공유했습니다',
]

export type ObservedQuestion = { step: number; qaLogId: number; type: QuestionType; answerStatus: number }

type FinishEvent = { seq: number; kind: 'finish-request'; at: number }

export type NetworkEvent = { seq: number; kind: 'answer-202'; status: number; qaLogId: number } | FinishEvent

export type InterviewRun = {
  observed: ObservedQuestion[]
  /** 답변 응답과 finish 요청의 순서 */
  events: NetworkEvent[]
  /** finish 요청 시각 (Date.now). 리포트 상태 대기 시간 측정 기준 */
  finishedAt: number
}

/**
 * 가짜 STT(installFakeSpeechRecognition)로 session.question부터 남은 모든 문항에 답해 면접을 끝낸다.
 * 문항마다: 질문 표시(유형 배지) → 발화 → 침묵 카운트다운 → 자동 제출 202 → 다음 질문 200.
 * 마지막 답변 202 뒤 finish가 자동 호출되어 /report/:sessionId로 이동할 때까지 기다린다.
 */
export async function answerAllQuestions(page: Page, session: CreatedSession): Promise<InterviewRun> {
  const { sessionId, maxQuestions } = session
  const events: NetworkEvent[] = []
  let seq = 0
  page.on('response', (response) => {
    const request = response.request()
    if (!isSubmitAnswer(response.url(), request.method())) return
    const { qaLogId } = request.postDataJSON() as { qaLogId: number }
    events.push({ seq: ++seq, kind: 'answer-202', status: response.status(), qaLogId })
  })
  page.on('request', (request) => {
    if (isFinish(request.url(), request.method())) events.push({ seq: ++seq, kind: 'finish-request', at: Date.now() })
  })

  let question: Question = session.question
  const observed: ObservedQuestion[] = []

  for (let step = question.step; step <= maxQuestions; step++) {
    expect(question.step).toBe(step)
    await expectQuestionShown(page, question, maxQuestions)

    const answerText = ANSWERS[(step - 1) % ANSWERS.length]
    // 발화와 침묵 대기(SILENCE_TIMEOUT_SEC)까지 포함해 기다린다
    const answered = page.waitForResponse((r) => isSubmitAnswer(r.url(), r.request().method()), {
      timeout: SILENCE_TIMEOUT_SEC * 1000 + 15_000,
    })
    const next =
      step < maxQuestions
        ? page.waitForResponse((r) => isNextQuestion(r.url(), r.request().method()), { timeout: QUESTION_TIMEOUT_MS })
        : null

    // 발화: 중간 결과는 자막에 회색으로, 최종 결과는 확정 텍스트로 표시된다
    const lang = await speak(page, answerText)
    expect(lang).toBe('ko-KR')
    await expect(page.getByTestId('transcript')).toHaveText(answerText)

    // 침묵 → 카운트다운 표시 → 자동 제출 (SILENCE_TIMEOUT_SEC 뒤)
    await expect(page.getByText(/침묵 감지 · \d초 후 자동 제출/)).toBeVisible({ timeout: SILENCE_TIMEOUT_SEC * 1000 })
    const answerResponse = await answered
    expect(answerResponse.status(), `Q${step} 답변 제출은 202`).toBe(202)
    const submitted = answerResponse.request().postDataJSON() as {
      qaLogId: number
      answerText: string
      answerTimeSec: number
    }
    expect(submitted.qaLogId).toBe(question.qaLogId)
    expect(submitted.answerText).toBe(answerText)
    expect(submitted.answerTimeSec).toBeGreaterThanOrEqual(SILENCE_TIMEOUT_SEC)
    observed.push({
      step,
      qaLogId: question.qaLogId,
      type: question.questionType,
      answerStatus: answerResponse.status(),
    })

    if (next) {
      const nextResponse = await next
      expect(nextResponse.status(), `Q${step + 1} 출제는 200`).toBe(200)
      question = (await nextResponse.json()) as Question
    }
  }

  // 마지막 답변 202 뒤에 finish가 자동 호출되고 리포트로 이동한다
  await page.waitForURL(`**/report/${sessionId}**`, { timeout: 60_000 })
  const finish = events.find((e): e is FinishEvent => e.kind === 'finish-request')
  if (!finish) throw new Error('finish 요청이 없다')
  return { observed, events, finishedAt: finish.at }
}
