// 면접 종료 뒤 리포트 결과 확인. 지금(AIS-59)은 Core API 세션 상태만 본다.
// AIS-26(SSE 알림·리포트 대시보드)이 끝나면 expectReportOutcome의 "화면 검사" 자리에
// SSE 알림 토스트·리포트 대시보드(완료) / 실패 안내·재분석 버튼(실패) 검사를 이어 붙인다.
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { getSessionDetail, type SessionDetail } from './api'

/** 리포트 생성 결과: 완료(COMPLETED) 또는 실패(FAILED) */
export type ReportOutcome = 'COMPLETED' | 'FAILED'

export type ReportOutcomeResult = {
  detail: SessionDetail
  /** 조회를 시작한 때부터 세션이 결과 상태가 될 때까지 걸린 시간(ms) */
  waitedMs: number
}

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
 * - 화면: AIS-26 구현 뒤 이어 붙인다 (아래 자리)
 */
export async function expectReportOutcome(
  page: Page,
  request: APIRequestContext,
  accessToken: string,
  sessionId: number,
  expected: ReportOutcome,
  { timeoutMs }: { timeoutMs: number },
): Promise<ReportOutcomeResult> {
  await expect(page, '리포트 화면에 있어야 한다').toHaveURL(new RegExp(`/report/${sessionId}(\\?|$)`))
  const result = await waitForSessionOutcome(request, accessToken, sessionId, expected, { timeoutMs })

  // 화면 검사 자리 (AIS-26): 지금 /report/:id는 v0 데모 화면이라 검사하지 않는다.
  // - COMPLETED: REPORT_READY SSE 알림 → 리포트 대시보드(종합 점수·문항별 피드백) 표시
  // - FAILED: REPORT_FAILED SSE 알림 → 실패 안내·재분석 버튼 표시

  return result
}
