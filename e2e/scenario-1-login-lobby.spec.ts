// 시나리오 1: 일반 로그인(화면 폼) → 대기실 카메라·마이크 점검 → 직군·경력 선택 → 세션 생성 → 면접 화면 첫 질문
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { newTestAccount, REFRESH_COOKIE_NAME, signup, type TestAccount } from './support/api'
import { expectCameraPlaying, expectQuestionShown, progressLabel, startInterview } from './support/interview'
import { trackSummary } from './support/media-tracker'

/** 마이크 레벨 막대 높이(%)를 일정 시간 샘플링한다 */
async function sampleMicLevels(page: import('@playwright/test').Page, samples = 30, intervalMs = 100) {
  const bars = page
    .getByText('마이크 입력 레벨', { exact: true })
    .locator('xpath=../..')
    .locator('[aria-hidden="true"] > span')
  await expect(bars.first()).toBeAttached()
  const peaks: number[] = []
  for (let i = 0; i < samples; i++) {
    const heights = await bars.evaluateAll((spans) => spans.map((s) => parseFloat((s as HTMLElement).style.height)))
    peaks.push(Math.max(...heights))
    await page.waitForTimeout(intervalMs)
  }
  return peaks
}

test('일반 로그인 후 대기실 장비 점검을 거쳐 면접 첫 질문까지 진입한다', async ({ page, account }) => {
  // 로그인 화면 폼으로 로그인 (계정은 fixture가 API로 가입해 둔다)
  await page.goto('/login')
  await expect(page.getByRole('tab', { name: '로그인' })).toHaveAttribute('aria-selected', 'true')
  await page.getByLabel('아이디').fill(account.loginId)
  await page.getByLabel('비밀번호', { exact: true }).fill(account.password)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await page.waitForURL('**/setup')
  await expect(page.getByRole('heading', { name: '면접 설정 및 장비 점검' })).toBeVisible()

  // 카메라: 가짜 장치 영상이 재생된다
  const size = await expectCameraPlaying(page)
  test.info().annotations.push({ type: 'camera', description: `${size.width}x${size.height}` })

  // 마이크: 연결 표시, 레벨 막대가 움직인다 (가짜 장치는 주기적으로 비프음을 낸다)
  await expect(page.getByText('마이크 연결됨')).toBeVisible()
  await expect(page.getByText('마이크 레벨을 보려면 화면을 한 번 클릭해 주세요.')).toHaveCount(0)
  await expect
    .poll(
      async () => {
        const peaks = await sampleMicLevels(page)
        return Math.max(...peaks) - Math.min(...peaks)
      },
      { message: '마이크 레벨 막대가 입력에 따라 변해야 한다', timeout: 20_000 },
    )
    .toBeGreaterThan(5)

  // 직군·경력 선택 → 세션 생성 → 면접 화면
  const session = await startInterview(page, { occupation: '정보통신(IT)', experience: '신입' })
  expect(session.status).toBe('IN_PROGRESS')
  expect(session.maxQuestions).toBeGreaterThan(0)
  expect(session.question.step).toBe(1)
  expect(session.question.questionText.trim()).not.toBe('')

  await expect(progressLabel(page, 1, session.maxQuestions)).toHaveText(`Q1 / ${session.maxQuestions}`)
  await expectQuestionShown(page, session.question, session.maxQuestions)
  test.info().annotations.push({ type: 'maxQuestions', description: String(session.maxQuestions) })

  // 대기실에서 얻은 스트림은 화면을 떠나며 정지되고, 면접 화면의 스트림만 살아 있다
  await expectCameraPlaying(page)
  const tracks = await trackSummary(page)
  expect(tracks.total).toBeGreaterThanOrEqual(4)
  expect(tracks.live, `live 트랙은 면접 화면 카메라·마이크 2개: ${tracks.kinds.join(', ')}`).toBe(2)
})

// AIS-86: Refresh Token은 HttpOnly 쿠키(유지 안 함 = 세션 쿠키, 유지 = Max-Age 쿠키). Access Token은 메모리에만 둔다
test.describe('로그인 상태 유지 (AIS-86)', () => {
  /** 로그인 화면 폼으로 로그인한다 */
  async function loginByForm(page: Page, account: TestAccount, rememberMe: boolean) {
    await page.goto('/login')
    const checkbox = page.getByRole('checkbox', { name: '로그인 상태 유지' })
    await expect(checkbox).not.toBeChecked()
    if (rememberMe) await checkbox.check()
    await page.getByLabel('아이디').fill(account.loginId)
    await page.getByLabel('비밀번호', { exact: true }).fill(account.password)
    await page.getByRole('button', { name: '로그인', exact: true }).click()
    await page.waitForURL('**/setup')
  }

  /** localStorage·sessionStorage 값 전체. 토큰이 들어 있으면 안 된다 */
  function storageValues(page: Page) {
    return page.evaluate(() =>
      [window.localStorage, window.sessionStorage].flatMap((s) => Object.keys(s).map((k) => `${k}=${s.getItem(k)}`)),
    )
  }

  async function expectLoggedIn(page: Page) {
    await page.goto('/history')
    await expect(page.getByRole('heading', { name: '내 면접 이력' })).toBeVisible()
  }

  for (const rememberMe of [false, true]) {
    test(`${rememberMe ? '체크하면' : '체크하지 않으면'} 새 탭·새로고침에서 유지되고, 브라우저를 닫았다 열면 ${rememberMe ? '유지된다' : '로그인 화면이다'}`, async ({
      page,
      account,
      browser,
      baseURL,
    }) => {
      await loginByForm(page, account, rememberMe)
      const refreshCookie = (await page.context().cookies()).find((c) => c.name === REFRESH_COOKIE_NAME)
      expect(refreshCookie, 'Refresh Token은 HttpOnly 쿠키로 받는다').toBeDefined()
      expect(refreshCookie?.httpOnly).toBe(true)
      // expires -1 = 세션 쿠키
      expect(refreshCookie?.expires === -1).toBe(!rememberMe)
      expect(await storageValues(page), 'JS 저장소에 토큰을 두지 않는다').not.toContainEqual(
        expect.stringContaining(refreshCookie?.value ?? '?'),
      )

      // 새로고침·새 탭: 쿠키는 브라우저 공용이라 로그인이 이어진다
      await page.reload()
      await expect(page.getByRole('heading', { name: '면접 설정 및 장비 점검' })).toBeVisible()
      await expectLoggedIn(await page.context().newPage())

      // 브라우저 종료 흉내: 세션 쿠키를 뺀 쿠키 jar로 새 browser context를 연다
      const { cookies } = await page.context().storageState()
      const reopened = await browser.newContext({
        baseURL,
        storageState: { cookies: cookies.filter((c) => c.expires !== -1), origins: [] },
      })
      try {
        const next = await reopened.newPage()
        await next.goto('/history')
        if (rememberMe) {
          await expect(next.getByRole('heading', { name: '내 면접 이력' })).toBeVisible()
        } else {
          await next.waitForURL('**/login')
          await expect(next.getByRole('button', { name: '로그인', exact: true })).toBeVisible()
        }
      } finally {
        await reopened.close()
      }
    })
  }

  test('한 탭에서 로그아웃하면 다른 탭도 로그인 화면으로 간다', async ({ page, account }) => {
    await loginByForm(page, account, true)
    const other = await page.context().newPage()
    await expectLoggedIn(other)

    await page.getByRole('button', { name: '사용자 메뉴' }).click()
    await page.getByRole('menuitem', { name: '로그아웃' }).click()
    await page.waitForURL('**/login')
    await other.waitForURL('**/login')
    expect((await page.context().cookies()).some((c) => c.name === REFRESH_COOKIE_NAME)).toBe(false)
  })

  test('한 탭에서 로그인하면 로그인 화면의 다른 탭도 로그인되고, 다른 계정으로 바꾸면 모든 탭이 그 계정이 된다', async ({
    page,
    account,
    request,
  }) => {
    const other = { ...newTestAccount(), name: 'E2E 다른 계정' }
    await signup(request, other)
    const tabB = await page.context().newPage()
    await page.goto('/login')
    await tabB.goto('/login')

    // A에서 X로 로그인 → 로그인 화면에 있던 B가 저절로 로그인되어 넘어간다
    await loginByForm(page, account, false)
    await tabB.waitForURL((url) => !url.pathname.startsWith('/login'))
    await expect(tabB.getByRole('button', { name: '사용자 메뉴' })).toContainText(account.name)

    // B에서 로그아웃 후 Y로 로그인 → A 헤더가 Y로 바뀐다
    await tabB.getByRole('button', { name: '사용자 메뉴' }).click()
    await tabB.getByRole('menuitem', { name: '로그아웃' }).click()
    await tabB.waitForURL('**/login')
    await page.waitForURL('**/login')
    await loginByForm(tabB, other, false)
    await page.waitForURL((url) => !url.pathname.startsWith('/login'))
    await expect(page.getByRole('button', { name: '사용자 메뉴' })).toContainText(other.name)
  })
})
