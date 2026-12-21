// 시나리오 6 (fake 모드, AIS-81): 일반 사용자는 음성으로만 답변하고, 텍스트 직접 입력은 관리자만 쓴다.
// - 음성 인식 막힘(권한 차단): 시간은 계속 흐르고, 다시 연결하면 인식한 내용을 이어 간다
// - 카메라 끊김: 다시 연결하면 미리보기가 돌아오고, 그동안 음성 인식은 끊기지 않는다
// - 음성 인식 미지원 브라우저: 일반 사용자는 대기실에서 시작할 수 없고, 관리자는 텍스트로 답변을 제출한다
// 관리자 계정을 만드는 API가 없어 /users/me 응답의 role만 바꾼다. 서버에서는 일반 계정이다
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { failRecognition, installFakeSpeechRecognition, removeSpeechRecognition, speak } from './support/fake-speech'
import {
  expectCameraPlaying,
  isSubmitAnswer,
  progressLabel,
  QUESTION_TIMEOUT_MS,
  startInterview,
} from './support/interview'
import { endTracks, trackSummary } from './support/media-tracker'

async function actAsAdmin(page: Page) {
  await page.route('**/api/v1/users/me', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), role: 'ROLE_ADMIN' } })
  })
}

async function remainingSec(page: Page): Promise<number> {
  const label = await page.getByLabel(/^남은 시간 \d+초$/).getAttribute('aria-label')
  return Number(label?.match(/\d+/)?.[0])
}

test(
  '일반 사용자는 텍스트 입력이 없고, 음성 인식이 막혀도 시간이 흐르며 다시 연결하면 답변을 이어 간다',
  { tag: '@fake' },
  async ({ authedPage: page }) => {
    await page.addInitScript(installFakeSpeechRecognition)
    await page.goto('/setup')
    const { maxQuestions } = await startInterview(page)
    await expect(progressLabel(page, 1, maxQuestions)).toBeVisible()
    await expect(page.getByTestId('transcript')).toBeVisible()
    await expect(page.getByRole('tab')).toHaveCount(0)
    await expect(page.getByLabel('답변 직접 입력')).toHaveCount(0)

    await speak(page, '막히기 전에 한 말')
    await failRecognition(page, 'not-allowed')
    const retry = page.getByRole('button', { name: '다시 연결' })
    await expect(retry).toBeVisible()
    await expect(page.getByText(/권한이 차단되었습니다/)).toBeVisible()
    await expect(page.getByLabel('답변 직접 입력')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /답변 제출 후/ })).toBeEnabled()
    await expect(page.getByRole('button', { name: '면접 종료' })).toBeEnabled()

    const blockedAt = await remainingSec(page)
    await page.waitForTimeout(3000)
    expect(await remainingSec(page), '막힌 동안에도 시간이 흐른다').toBeLessThan(blockedAt)

    await retry.click()
    await expect(retry).toHaveCount(0)

    await speak(page, '다시 이어서 한 말')
    const answerText = '막히기 전에 한 말 다시 이어서 한 말'
    await expect(page.getByTestId('transcript')).toHaveText(answerText)
    const answered = page.waitForResponse((r) => isSubmitAnswer(r.url(), r.request().method()))
    await page.getByRole('button', { name: /답변 제출 후/ }).click()
    const response = await answered
    expect(response.status()).toBe(202)
    expect(response.request().postDataJSON()).toMatchObject({ answerText })
  },
)

test(
  '카메라가 끊기면 다시 연결로 미리보기가 돌아오고, 음성 인식과 답변은 끊기지 않는다',
  { tag: '@fake' },
  async ({ authedPage: page }) => {
    await page.addInitScript(installFakeSpeechRecognition)
    await page.goto('/setup')
    const { maxQuestions } = await startInterview(page)
    await expect(progressLabel(page, 1, maxQuestions)).toBeVisible()
    await expectCameraPlaying(page)
    await speak(page, '카메라가 꺼지기 전 답변')

    await endTracks(page, 'video')
    await expect(page.getByText(/카메라 연결이 끊어졌습니다/)).toBeVisible()
    await expect(page.getByText('카메라에 접근할 수 없습니다')).toBeVisible()
    await expect(page.getByText('마이크 연결됨')).toBeVisible()
    const lostAt = await remainingSec(page)

    await page.getByRole('button', { name: '다시 연결' }).click()
    await expect(page.getByRole('button', { name: '다시 연결' })).toHaveCount(0)
    await expectCameraPlaying(page)
    expect((await trackSummary(page)).live, '카메라·마이크 트랙 2개').toBe(2)
    await expect.poll(() => remainingSec(page), { message: '시간은 계속 흐른다' }).toBeLessThan(lostAt)

    // 인식이 다시 시작되지 않았으므로 이어 말한 내용이 같은 답변에 붙는다
    await speak(page, '꺼진 뒤 답변')
    await expect(page.getByTestId('transcript')).toHaveText('카메라가 꺼지기 전 답변 꺼진 뒤 답변')
  },
)

test(
  '음성 인식 미지원 브라우저면 일반 사용자는 대기실에서 시작할 수 없다',
  { tag: '@fake' },
  async ({ authedPage: page }) => {
    await page.addInitScript(removeSpeechRecognition)
    await page.goto('/setup')
    await expect(page.getByText('음성 인식을 지원하지 않는 브라우저입니다')).toBeVisible()
    await expect(page.getByText(/최신 Chrome 브라우저로 다시 접속/)).toBeVisible()
    // 다른 시작 조건(직무·장치)을 채워도 막힌다
    await page.getByRole('radio', { name: '정보통신(IT)' }).click()
    await expect(page.getByText('마이크 연결됨')).toBeVisible()
    await expect(page.getByRole('button', { name: '모의 면접 시작하기' })).toBeDisabled()
  },
)

test(
  '관리자는 미지원 브라우저에서도 시작해 텍스트로 답변을 제출한다',
  { tag: '@fake' },
  async ({ authedPage: page }) => {
    await actAsAdmin(page)
    await page.addInitScript(removeSpeechRecognition)
    await page.goto('/setup')
    const { maxQuestions } = await startInterview(page)
    await expect(progressLabel(page, 1, maxQuestions)).toBeVisible()
    await expect(page.getByRole('tab', { name: '텍스트 직접 입력' })).toHaveAttribute('aria-selected', 'true')

    const answerText = '관리자가 텍스트로 입력한 답변입니다'
    await page.getByLabel('답변 직접 입력').fill(answerText)
    const answered = page.waitForResponse((r) => isSubmitAnswer(r.url(), r.request().method()))
    await page.getByRole('button', { name: /답변 제출 후/ }).click()
    const response = await answered
    expect(response.status()).toBe(202)
    expect(response.request().postDataJSON()).toMatchObject({ answerText })
    await expect(progressLabel(page, 2, maxQuestions)).toBeVisible({ timeout: QUESTION_TIMEOUT_MS })
  },
)
