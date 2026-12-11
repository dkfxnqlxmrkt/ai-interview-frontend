// 면접 종료 뒤 리포트 결과 확인: Core API 세션 상태(AIS-59) + 리포트 화면(AIS-26).
// 앱은 리포트 화면을 폴링하지 않으므로, 분석 대기 화면이 결과 화면으로 바뀌는 것은 SSE 알림(REPORT_READY·REPORT_FAILED)
// 또는 첫 진입 시 세션 조회 결과다. SSE 수신 자체는 헤더 벨의 읽지 않음 배지와 알림 메뉴 항목으로 확인한다.
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { getSessionDetail, type SessionDetail } from './api'

/** 리포트 생성 결과: 완료(COMPLETED) 또는 실패(FAILED) */
export type ReportOutcome = 'COMPLETED' | 'FAILED'

export type ReportOutcomeResult = {
  detail: SessionDetail
  /** 조회를 시작한 때부터 세션이 결과 상태가 될 때까지 걸린 시간(ms) */
  waitedMs: number
}

export type ReportScreenResult = ReportOutcomeResult & {
  /** 결과 화면(대시보드·실패 안내)이 처음 보인 시각 (Date.now) */
  screenVisibleAt: number
}

/** 화면 문구 (src/components/report, src/notifications) */
const TEXT = {
  analyzing: 'AI가 답변을 분석하고 있습니다',
  dashboard: '면접 결과 코칭 리포트',
  failed: '리포트 생성에 실패했습니다',
  reanalyze: '다시 분석 요청하기',
  readyNotification: '면접 리포트가 완성되었습니다',
  failedNotification: '리포트 생성에 실패했습니다',
} as const

/** 결과 화면이 보인 뒤 SSE 알림(벨 배지)을 기다리는 한도 */
const NOTIFICATION_TIMEOUT_MS = 10_000

/** 세션 status가 결과 상태(COMPLETED·FAILED)가 될 때까지 폴링한다. 다른 결과로 끝나면 바로 실패한다 */
export async function waitForSessionOutcome(
  request: APIRequestContext,
  accessToken: string,
  sessionId: number,
  expected: ReportOutcome,
  { timeoutMs }: { timeoutMs: number },
): Promise<ReportOutcomeResult> {
  const startedAt = Date.now()
  let detail: SessionDetail | undefined
  await expect
    .poll(
      async () => {
        detail = await getSessionDetail(request, accessToken, sessionId)
        return detail.status
      },
      {
        message: `세션 ${sessionId} status가 ${expected}가 되어야 한다`,
        timeout: timeoutMs,
        intervals: [1_000, 2_000],
      },
    )
    .toMatch(/^(COMPLETED|FAILED)$/)
  expect(detail!.status, `세션 ${sessionId} 리포트 결과`).toBe(expected)
  return { detail: detail!, waitedMs: Date.now() - startedAt }
}

/**
 * 면접 종료 뒤 리포트 결과를 확인한다.
 * - API: 세션 status가 expected가 된다
 * - 화면: 새로고침 없이 결과 화면으로 바뀐다
 *   - COMPLETED: 대시보드(종합 점수·범주 4개·문항별 피드백)
 *   - FAILED: 실패 안내·재분석 버튼
 * - SSE: 벨에 읽지 않음 배지가 뜨고, 알림 메뉴에 이 결과(REPORT_READY·REPORT_FAILED) 항목이 있다
 */
export async function expectReportOutcome(
  page: Page,
  request: APIRequestContext,
  accessToken: string,
  sessionId: number,
  expected: ReportOutcome,
  { timeoutMs }: { timeoutMs: number },
): Promise<ReportScreenResult> {
  await expect(page, '리포트 화면에 있어야 한다').toHaveURL(new RegExp(`/report/${sessionId}(\\?|$)`))

  // 결과 화면이 뜨는 시각을 재려고 API 폴링과 함께 기다린다
  const heading = page.getByRole('heading', { name: expected === 'COMPLETED' ? TEXT.dashboard : TEXT.failed })
  const screenShown = expect(heading, `결과 화면(${expected})`)
    .toBeVisible({ timeout: timeoutMs })
    .then(() => Date.now())
  screenShown.catch(() => undefined)

  const result = await waitForSessionOutcome(request, accessToken, sessionId, expected, { timeoutMs })
  const screenVisibleAt = await screenShown

  if (expected === 'COMPLETED') {
    await expect(page.getByRole('img', { name: /^종합 점수 \d+(\.\d)?점$/ }), '종합 점수').toBeVisible()
    await expect(page.getByRole('list', { name: '범주별 점수' }).getByRole('listitem'), '범주 4개').toHaveCount(4)
    await expect(page.getByTestId('report-question'), '문항별 피드백 = 출제 문항 수').toHaveCount(
      result.detail.qaLogs.length,
    )
  } else {
    await expect(page.getByRole('button', { name: TEXT.reanalyze }), '재분석 버튼').toBeEnabled()
  }

  // SSE 알림 수신: 벨 배지 → 메뉴 항목. 메뉴를 열면 읽음 처리된다
  const bell = page.getByRole('button', { name: /^알림 \d+개 읽지 않음$/ })
  await expect(bell, 'SSE 알림 읽지 않음 배지').toBeVisible({ timeout: NOTIFICATION_TIMEOUT_MS })
  await bell.click()
  const title = expected === 'COMPLETED' ? TEXT.readyNotification : TEXT.failedNotification
  await expect(page.getByRole('menuitem', { name: new RegExp(title) }), `알림 메뉴: ${title}`).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: '알림', exact: true }), '메뉴를 닫으면 읽음 처리').toBeVisible()

  return { ...result, screenVisibleAt }
}

/**
 * FAILED 화면에서 재분석을 요청한다: 버튼 → finish 202(status ANALYZING) → 분석 대기 화면, 세션 status ANALYZING.
 * 재분석 결과(다시 FAILED 또는 COMPLETED)는 기다리지 않는다.
 */
export async function requestReanalysis(
  page: Page,
  request: APIRequestContext,
  accessToken: string,
  sessionId: number,
): Promise<void> {
  const finish = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' &&
      new URL(r.url()).pathname === `/api/v1/interviews/sessions/${sessionId}/finish`,
  )
  await page.getByRole('button', { name: TEXT.reanalyze }).click()
  const response = await finish
  expect(response.status(), '재분석 finish는 202').toBe(202)
  expect(((await response.json()) as { status: string }).status, '재분석 응답 status').toBe('ANALYZING')
  await expect(page.getByRole('heading', { name: TEXT.analyzing }), '분석 대기 화면').toBeVisible()
  const detail = await getSessionDetail(request, accessToken, sessionId)
  expect(detail.status, '재분석 뒤 세션 status').toBe('ANALYZING')
}
