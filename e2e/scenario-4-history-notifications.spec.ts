// 시나리오 4: 면접 이력(/history)·리포트 접근 제한·SSE 알림 토스트·로그아웃 시 SSE 종료 (AIS-26).
// 세션 준비는 Core API로 한다(support/sessions.ts). 면접 화면 흐름은 시나리오 2가 검사한다.
// - 데이터가 필요한 시나리오(이력 목록·페이징, 토스트)는 채점·리포트가 바로 끝나는 fake 모드 전용(@fake)
// - 빈 이력·오류·다른 계정 리포트·로그아웃은 LLM 결과와 무관해 모든 모드에서 돈다
// 네트워크 가로채기(page.route)는 이 파일에서만 한다. 앱 코드·페이지 크기(HISTORY_PAGE_SIZE)는 그대로 쓰고,
// 페이지 크기는 앱이 보내는 이력 요청의 size로 알아낸다.
import type { Request } from '@playwright/test'
import { formatScore } from '../src/lib/score'
import { expect, test } from './fixtures'
import { login, newTestAccount, signup } from './support/api'
import { waitForSessionOutcome } from './support/report'
import { answerAllApi, createSessionApi, finishApi, listSessionsApi, runInterviewApi } from './support/sessions'

const SESSIONS_PATH = '/api/v1/interviews/sessions'
const SUBSCRIBE_PATH = '/api/v1/notifications/subscribe'

/** fake 리포트는 수 초 안에 끝난다 */
const REPORT_TIMEOUT_MS = 60_000

function isHistoryList(request: Request) {
  return request.method() === 'GET' && new URL(request.url()).pathname === SESSIONS_PATH
}

function isSubscribe(request: Request) {
  return new URL(request.url()).pathname === SUBSCRIBE_PATH
}

test.describe('면접 이력', () => {
  test(
    '면접을 마친 계정은 이력 목록·점수·평균을 보고, 페이지 크기를 넘는 이력은 더 보기로 이어서 본다',
    { tag: '@fake' },
    async ({ authedPage: page, request, tokens }) => {
      const { accessToken } = tokens
      // 앱의 이력 페이지 크기: 빈 계정으로 한 번 열어 요청의 size를 읽는다
      const probe = page.waitForRequest(isHistoryList)
      await page.goto('/history')
      const HISTORY_PAGE_SIZE = Number(new URL((await probe).url()).searchParams.get('size'))
      expect(HISTORY_PAGE_SIZE, '이력 페이지 크기').toBeGreaterThan(0)
      await expect(page.getByRole('heading', { name: '아직 진행한 면접이 없어요' })).toBeVisible()

      // 페이지 크기보다 하나 많게: 오래된 진행 중 세션(HISTORY_PAGE_SIZE - 1개) + 최근 완료 면접 2회
      const inProgressCount = HISTORY_PAGE_SIZE - 1
      for (let i = 0; i < inProgressCount; i++) await createSessionApi(request, accessToken)
      const completed = []
      for (let i = 0; i < 2; i++) {
        const session = await runInterviewApi(request, accessToken)
        await waitForSessionOutcome(request, accessToken, session.sessionId, 'COMPLETED', {
          timeoutMs: REPORT_TIMEOUT_MS,
        })
        completed.push(session.sessionId)
      }
      const total = inProgressCount + completed.length
      expect(total).toBeGreaterThan(HISTORY_PAGE_SIZE)

      const all = await listSessionsApi(request, accessToken)
      expect(all.totalElements).toBe(total)
      const scores = all.content.filter((s) => s.totalScore !== null).map((s) => s.totalScore!)
      expect(scores, '완료 면접 2회의 점수').toHaveLength(2)
      const average = formatScore(scores.reduce((a, b) => a + b, 0) / scores.length)

      await page.reload()
      await expect(page.getByRole('heading', { name: '내 면접 이력' })).toBeVisible()

      const list = page.getByRole('list', { name: '면접 이력' })
      const rows = list.getByRole('link')
      await expect(rows).toHaveCount(HISTORY_PAGE_SIZE)
      // 최근 순: 완료 면접 2회가 맨 위, 상태 배지·점수가 보인다
      const latest = [...completed].reverse()
      for (const [i, sessionId] of latest.entries()) {
        const row = rows.nth(i)
        await expect(row).toHaveAttribute('href', `/report/${sessionId}`)
        await expect(row).toContainText('분석 완료')
        await expect(row).toContainText('정보통신(IT)')
        const score = all.content.find((s) => s.sessionId === sessionId)!.totalScore
        await expect(row).toContainText(formatScore(score))
      }
      await expect(rows.nth(2)).toContainText('진행 중')

      // 통계: 총 면접 수는 전체, 평균은 불러온 이력 기준이라 "최근 n회"를 붙인다
      await expect(page.getByText(`${total}회`, { exact: true })).toBeVisible()
      await expect(page.getByText(`(최근 ${HISTORY_PAGE_SIZE}회)`)).toBeVisible()
      await expect(page.getByText(`${average}점`, { exact: true })).toBeVisible()

      // 더 보기: 다음 페이지를 이어 붙이고, 끝까지 불러오면 버튼과 "최근 n회"가 사라진다
      const secondPage = page.waitForResponse((r) => isHistoryList(r.request()))
      await page.getByRole('button', { name: '더 보기' }).click()
      expect(new URL((await secondPage).url()).searchParams.get('page')).toBe('1')
      await expect(rows).toHaveCount(total)
      await expect(page.getByRole('button', { name: '더 보기' })).toHaveCount(0)
      await expect(page.getByText(/\(최근 \d+회\)/)).toHaveCount(0)
      await expect(page.getByText(`${average}점`, { exact: true })).toBeVisible()

      // 행을 누르면 그 면접의 리포트 대시보드로 간다
      await rows.first().click()
      await page.waitForURL(`**/report/${latest[0]}`)
      await expect(page.getByRole('heading', { name: '면접 결과 코칭 리포트' })).toBeVisible()
    },
  )

  test('새 계정의 이력은 빈 상태 안내와 첫 면접 시작 링크를 보여준다', async ({ authedPage: page }) => {
    await page.goto('/history')
    await expect(page.getByRole('heading', { name: '아직 진행한 면접이 없어요' })).toBeVisible()
    await expect(page.getByRole('list', { name: '면접 이력' })).toHaveCount(0)
    await page.getByRole('link', { name: '첫 모의 면접 시작하기' }).click()
    await page.waitForURL('**/setup')
  })

  test('이력 조회가 실패하면 오류 안내를 보여주고 다시 시도로 복구한다', async ({ authedPage: page }) => {
    // 다시 시도를 누르기 전까지의 조회를 500으로 바꾼다. CORS 헤더는 실제 응답 것을 그대로 쓴다.
    // (dev StrictMode는 첫 조회를 한 번 취소하고 다시 보내므로 횟수가 아니라 플래그로 나눈다)
    let failing = true
    let failures = 0
    await page.route(
      (url) => url.pathname === SESSIONS_PATH,
      async (route) => {
        if (!isHistoryList(route.request()) || !failing) return route.fallback()
        failures++
        const real = await route.fetch()
        await route.fulfill({
          response: real,
          status: 500,
          json: {
            timestamp: new Date().toISOString(),
            status: 500,
            code: 'INTERNAL_ERROR',
            message: '서버 내부 오류가 발생했습니다.',
            path: SESSIONS_PATH,
            traceId: 'e2e-trace-history',
          },
        })
      },
    )

    await page.goto('/history')
    const alert = page.getByRole('alert').filter({ hasText: '면접 이력을 불러오지 못했습니다' })
    await expect(alert.getByRole('heading', { name: '면접 이력을 불러오지 못했습니다' })).toBeVisible()
    await expect(alert).toContainText('서버 내부 오류가 발생했습니다.')
    expect(failures, '오류 응답을 받은 조회').toBeGreaterThanOrEqual(1)

    failing = false
    const retried = page.waitForResponse((r) => isHistoryList(r.request()))
    await alert.getByRole('button', { name: '다시 시도' }).click()
    expect((await retried).status(), '다시 시도는 실제 API').toBe(200)
    await expect(page.getByRole('heading', { name: '아직 진행한 면접이 없어요' })).toBeVisible()
    await expect(alert).toHaveCount(0)
  })
})

test('다른 계정의 면접 리포트는 찾을 수 없다고 안내한다', async ({ authedPage: page, request }) => {
  const other = newTestAccount()
  await signup(request, other)
  const otherTokens = await login(request, other)
  const { sessionId } = await createSessionApi(request, otherTokens.accessToken)

  const detail = page.waitForResponse(
    (r) => r.request().method() === 'GET' && new URL(r.url()).pathname === `${SESSIONS_PATH}/${sessionId}`,
  )
  await page.goto(`/report/${sessionId}`)
  expect((await detail).status(), '다른 사용자의 세션은 404').toBe(404)
  const alert = page.getByRole('alert')
  await expect(alert.getByRole('heading', { name: '면접 기록을 찾을 수 없습니다' })).toBeVisible()
  await expect(alert).toContainText('다른 계정의 면접입니다')
  await expect(alert.getByRole('button', { name: '다시 시도' }), '404는 재시도 버튼 없음').toHaveCount(0)
  await alert.getByRole('link', { name: '면접 이력 보기' }).click()
  await page.waitForURL('**/history')
})

test(
  '다른 화면에서 받은 리포트 완료 토스트의 보러가기로 대시보드에 간다',
  { tag: '@fake' },
  async ({ authedPage: page, request, tokens }) => {
    const { accessToken } = tokens
    // 면접 답변까지 마친 상태에서 이력 화면으로 옮겨 간 뒤 finish → 리포트가 이력 화면에 있는 동안 완성된다
    const session = await createSessionApi(request, accessToken)
    await answerAllApi(request, accessToken, session)

    const subscribed = page.waitForResponse((r) => isSubscribe(r.request()) && r.status() === 200)
    await page.goto('/history')
    await subscribed
    const row = page.getByRole('list', { name: '면접 이력' }).getByRole('link', { name: /진행 중/ })
    await expect(row).toHaveAttribute('href', `/interview/${session.sessionId}`)

    const finishedAt = Date.now()
    await finishApi(request, accessToken, session.sessionId)

    // REPORT_READY 토스트: 제목·점수 설명·보러가기
    const toast = page.locator('[data-sonner-toast]').filter({ hasText: '면접 리포트가 완성되었습니다' })
    await expect(toast).toBeVisible({ timeout: REPORT_TIMEOUT_MS })
    const toastAfterFinishMs = Date.now() - finishedAt
    await expect(toast).toContainText(/종합 점수 \d+(\.\d)?점/)
    await expect(page).toHaveURL(/\/history$/)
    // 같은 알림으로 이력 행이 새로고침 없이 분석 완료로 바뀐다
    await expect(page.getByRole('list', { name: '면접 이력' }).getByRole('link').first()).toContainText('분석 완료')

    await toast.getByRole('button', { name: '보러가기' }).click()
    await page.waitForURL(`**/report/${session.sessionId}`)
    await expect(page.getByRole('heading', { name: '면접 결과 코칭 리포트' })).toBeVisible()
    await expect(page.getByRole('img', { name: /^종합 점수 \d+(\.\d)?점$/ })).toBeVisible()

    test.info().annotations.push({ type: 'toastAfterFinishMs', description: String(toastAfterFinishMs) })
  },
)

test('로그아웃하면 SSE 알림 연결이 끝나고 다시 연결하지 않는다', async ({ authedPage: page }) => {
  const subscribes: { request: Request; ended: boolean }[] = []
  page.on('request', (request) => {
    if (isSubscribe(request)) subscribes.push({ request, ended: false })
  })
  const markEnded = (request: Request) => {
    const entry = subscribes.find((s) => s.request === request)
    if (entry) entry.ended = true
  }
  page.on('requestfinished', markEnded)
  page.on('requestfailed', markEnded)

  const subscribed = page.waitForResponse((r) => isSubscribe(r.request()) && r.status() === 200)
  await page.goto('/history')
  const open = (await subscribed).request()
  expect(subscribes.find((s) => s.request === open)?.ended, '로그인 중에는 연결이 열려 있다').toBe(false)

  await page.getByRole('button', { name: '사용자 메뉴' }).click()
  await page.getByRole('menuitem', { name: '로그아웃' }).click()
  await page.waitForURL('**/login')
  const countAtLogout = subscribes.length

  await expect.poll(() => subscribes.every((s) => s.ended), { message: '모든 SSE 요청이 끝나야 한다' }).toBe(true)
  // fetch-event-source 재시도 간격(1초)보다 길게 지켜본다
  await page.waitForTimeout(3_000)
  expect(subscribes.length, '로그아웃 뒤 SSE 재연결 없음').toBe(countAtLogout)
  await expect(page.getByRole('button', { name: /^알림/ })).toHaveCount(0)
})
