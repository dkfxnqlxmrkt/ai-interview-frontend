// 시나리오 1: 일반 로그인(화면 폼) → 대기실 카메라·마이크 점검 → 직군·경력 선택 → 세션 생성 → 면접 화면 첫 질문
import { expect, test } from './fixtures'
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
  await page.getByLabel('비밀번호').fill(account.password)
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

// AIS-86: sessionStorage는 탭마다 따로라 같은 context의 새 탭이 "브라우저를 닫고 다시 연 것"을 대신한다
test('로그인 상태 유지를 체크하지 않으면 새 탭에서 다시 로그인하고, 체크하면 새 탭에서도 유지된다', async ({
  page,
  account,
}) => {
  /** 지금 보이는 로그인 화면에서 로그인하고 afterLogin 경로로 가는지 본다 */
  async function loginByForm(target: typeof page, rememberMe: boolean, afterLogin: string) {
    const checkbox = target.getByRole('checkbox', { name: '로그인 상태 유지' })
    await expect(checkbox).not.toBeChecked()
    if (rememberMe) await checkbox.check()
    await target.getByLabel('아이디').fill(account.loginId)
    await target.getByLabel('비밀번호').fill(account.password)
    await target.getByRole('button', { name: '로그인', exact: true }).click()
    await target.waitForURL(`**${afterLogin}`)
  }

  // 체크 안 함(기본): 새 탭은 로그인 화면으로 간다
  await page.goto('/login')
  await loginByForm(page, false, '/setup')
  const second = await page.context().newPage()
  await second.goto('/history')
  await second.waitForURL('**/login')
  await expect(second.getByRole('button', { name: '로그인', exact: true })).toBeVisible()

  // 체크: 보호 화면에서 넘어온 로그인이라 /history로 돌아가고, 새 탭에서도 로그인이 유지된다
  await loginByForm(second, true, '/history')
  const third = await page.context().newPage()
  await third.goto('/history')
  await expect(third.getByRole('heading', { name: '내 면접 이력' })).toBeVisible()
  expect(third.url()).toContain('/history')
})
