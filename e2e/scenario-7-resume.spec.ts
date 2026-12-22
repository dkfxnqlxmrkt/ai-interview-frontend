// 시나리오 7 (fake 모드, AIS-82): 중단된 면접 이어하기
// - 탭을 닫고 새 탭의 이력에서 들어가 끝까지 진행하면 리포트가 만들어진다
// - 새로고침해도 인식한 답변이 남고 답변 시간이 90초로 돌아가지 않는다
import { ANSWER_TIME_LIMIT_SEC } from '../src/lib/interview-config'
import { expect, test } from './fixtures'
import { getSessionDetail } from './support/api'
import { installFakeSpeechRecognition, speak } from './support/fake-speech'
import {
  answerAllQuestions,
  expectCameraPlaying,
  expectQuestionShown,
  isNextQuestion,
  isSubmitAnswer,
  progressLabel,
  QUESTION_TIMEOUT_MS,
  remainingSec,
  startInterview,
  type Question,
} from './support/interview'
import { expectReportOutcome } from './support/report'

/** fake 리포트는 수 초 안에 끝난다 */
const REPORT_TIMEOUT_MS = 60_000

test(
  '면접 도중 탭을 닫아도 이력에서 이어 끝까지 진행하면 리포트가 만들어진다',
  { tag: '@fake' },
  async ({ authedPage: page, request, tokens }) => {
    await page.addInitScript(installFakeSpeechRecognition)
    await page.goto('/setup')
    const session = await startInterview(page)
    const { sessionId, maxQuestions } = session
    await expectQuestionShown(page, session.question, maxQuestions)

    // Q1에 답하고 Q2를 받은 상태에서 탭을 닫는다
    await speak(page, '탭을 닫기 전에 한 답변입니다')
    const next = page.waitForResponse((r) => isNextQuestion(r.url(), r.request().method()), {
      timeout: QUESTION_TIMEOUT_MS,
    })
    await page.getByRole('button', { name: /답변 제출 후/ }).click()
    const question = (await (await next).json()) as Question
    await expectQuestionShown(page, question, maxQuestions)
    const leftAt = Date.now()
    await page.close()

    // 새 탭: 로그인(Refresh Token 쿠키)은 유지되고 sessionStorage는 비어 있다
    const resumed = await page.context().newPage()
    await resumed.addInitScript(installFakeSpeechRecognition)
    await resumed.goto('/history')
    const row = resumed.getByRole('list', { name: '면접 이력' }).getByRole('link', { name: /진행 중/ })
    await expect(row).toContainText('시작 후 24시간 안에 이어할 수 있어요')
    // 나가 있는 동안에도 시간이 흐른 것을 볼 수 있게 잠깐 둔다
    await resumed.waitForTimeout(3_000)
    await row.click()
    await resumed.waitForURL(`**/interview/${sessionId}`)
    await expectQuestionShown(resumed, question, maxQuestions)
    const awaySec = Math.floor((Date.now() - leftAt) / 1000)
    await expect
      .poll(() => remainingSec(resumed), { message: '나가 있는 동안에도 시간이 흐른다' })
      .toBeLessThanOrEqual(ANSWER_TIME_LIMIT_SEC - awaySec + 1)
    await expectCameraPlaying(resumed)

    await answerAllQuestions(resumed, { ...session, question })
    const { detail } = await expectReportOutcome(resumed, request, tokens.accessToken, sessionId, 'COMPLETED', {
      timeoutMs: REPORT_TIMEOUT_MS,
    })
    expect(detail.qaLogs).toHaveLength(maxQuestions)
    expect(detail.qaLogs[0].answerText).toBe('탭을 닫기 전에 한 답변입니다')
  },
)

test(
  '새로고침해도 인식한 답변이 남아 이어서 제출되고 답변 시간이 초기화되지 않는다',
  { tag: '@fake' },
  async ({ authedPage: page, request, tokens }) => {
    await page.addInitScript(installFakeSpeechRecognition)
    await page.goto('/setup')
    const { sessionId, maxQuestions, question } = await startInterview(page)
    await expect(progressLabel(page, 1, maxQuestions)).toBeVisible()

    await speak(page, '새로고침 전에 한 말')
    await page.waitForTimeout(3_000)
    const before = await remainingSec(page)
    expect(before).toBeLessThan(ANSWER_TIME_LIMIT_SEC)

    await page.reload()
    await expect(progressLabel(page, 1, maxQuestions)).toBeVisible()
    await expect(page.getByTestId('transcript')).toHaveText('새로고침 전에 한 말')
    await expect.poll(() => remainingSec(page), { message: '새로고침해도 시간이 이어진다' }).toBeLessThanOrEqual(before)

    await speak(page, '새로고침 뒤에 한 말')
    const answerText = '새로고침 전에 한 말 새로고침 뒤에 한 말'
    await expect(page.getByTestId('transcript')).toHaveText(answerText)
    const answered = page.waitForResponse((r) => isSubmitAnswer(r.url(), r.request().method()))
    await page.getByRole('button', { name: /답변 제출 후/ }).click()
    const response = await answered
    expect(response.status()).toBe(202)
    expect(response.request().postDataJSON()).toMatchObject({ qaLogId: question.qaLogId, answerText })
    const detail = await getSessionDetail(request, tokens.accessToken, sessionId)
    expect(detail.qaLogs[0].answerText, '서버에 저장된 답변').toBe(answerText)

    // 다음 문항에는 이전 답변이 남지 않는다
    await expect(progressLabel(page, 2, maxQuestions)).toBeVisible({ timeout: QUESTION_TIMEOUT_MS })
    await expect(page.getByTestId('transcript')).not.toContainText('새로고침')
  },
)
