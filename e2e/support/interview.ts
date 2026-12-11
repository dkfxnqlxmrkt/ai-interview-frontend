// 대기실·면접 화면 공용 동작. AIS-26(SSE·리포트) 시나리오도 이 함수로 면접을 끝낸 뒤 이어 붙인다.
import { expect, type Page } from '@playwright/test'

/** AI Worker(로컬 Ollama LLM) 질문 생성 대기 한도 */
export const QUESTION_TIMEOUT_MS = 180_000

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

/** 질문 카드 영역 */
export function questionArea(page: Page) {
  return page.getByRole('region', { name: '면접 질문과 답변' })
}

/** 질문이 화면에 표시됐는지 확인한다: 진행 수, 질문 텍스트, 유형 배지 */
export async function expectQuestionShown(page: Page, question: Question, maxQuestions: number) {
  await expect(progressLabel(page, question.step, maxQuestions)).toHaveText(`Q${question.step} / ${maxQuestions}`)
  const area = questionArea(page)
  // LLM이 만든 질문이라 공백·줄바꿈이 섞일 수 있다. 앞부분으로 찾는다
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
