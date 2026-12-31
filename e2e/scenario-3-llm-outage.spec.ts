// 시나리오 3 (outage 모드): LLM 장애에서 면접이 계속되고, 면접을 끝낸 뒤 세션이 FAILED가 된다
// worker가 LLM_PROVIDER=ollama, OLLAMA_BASE_URL=http://127.0.0.1:1(닫힌 포트)로 떠 있어야 한다 (support/llm-mode.ts)
// - 꼬리 질문 차례(Q2)에 LLM 호출이 즉시 실패해 본질문(MAIN)으로 대체된다. [꼬리 질문] 배지가 나오지 않는다
// - 문항 채점이 재시도 뒤 DLQ로 가고, 세션 status가 FAILED가 된다 (걸리는 시간은 README "LLM 모드")
// - 새 이벤트 흐름은 채점이 하나라도 최종 실패하면 바로 FAILED라서 그때 다른 문항은 ANALYZING일 수 있다
// - 화면은 SSE REPORT_FAILED로 실패 안내·재분석 버튼이 뜨고, 재분석을 누르면 finish 202 → 분석 대기 화면(세션 ANALYZING)
import { expect, test } from './fixtures'
import { installFakeSpeechRecognition, runningRecognitions } from './support/fake-speech'
import { answerAllQuestions, startInterview } from './support/interview'
import { trackSummary } from './support/media-tracker'
import { expectReportOutcome, requestReanalysis } from './support/report'

const SESSION_FAILED_TIMEOUT_MS = 120_000

test(
  'LLM 장애에서 꼬리 질문 대신 본질문으로 면접이 이어지고 끝난 뒤 세션이 FAILED가 된다',
  { tag: '@outage' },
  async ({ authedPage: page, request, tokens }) => {
    await page.addInitScript(installFakeSpeechRecognition)

    await page.goto('/setup')
    await expect(page.getByRole('heading', { name: '면접 설정 및 장비 점검' })).toBeVisible()
    const session = await startInterview(page)
    const { sessionId, maxQuestions } = session
    expect(maxQuestions, '꼬리 질문 차례가 있으려면 2문항 이상').toBeGreaterThanOrEqual(2)

    // answerAllQuestions가 MAIN 문항마다 `질문 n` 표시와 [꼬리 질문] 배지 없음을 확인한다
    const { observed, finishedAt } = await answerAllQuestions(page, session)

    // 꼬리 질문 차례(Q2 등)를 포함해 모든 문항이 MAIN으로 대체되어 면접이 끝까지 진행된다
    expect(
      observed.map((o) => o.type),
      '모든 문항이 MAIN (꼬리 질문 → MAIN 대체)',
    ).toEqual(Array(maxQuestions).fill('MAIN'))
    expect(observed, '모든 문항 답변 제출').toHaveLength(maxQuestions)

    await expect.poll(async () => (await trackSummary(page)).live, { message: '미디어 트랙 정리' }).toBe(0)
    expect(await runningRecognitions(page)).toBe(0)

    // 리포트 생성 실패: 세션 status FAILED, 화면은 실패 안내·재분석 버튼
    const { detail, waitedMs, screenVisibleAt } = await expectReportOutcome(
      page,
      request,
      tokens.accessToken,
      sessionId,
      'FAILED',
      {
        timeoutMs: SESSION_FAILED_TIMEOUT_MS,
      },
    )
    const analysis = detail.qaLogs.map((qa) => qa.analysisStatus)
    expect(analysis, '채점에 실패한 문항').toContain('FAILED')
    expect(analysis, '채점에 성공한 문항 없음').not.toContain('COMPLETED')

    const sinceFinishMs = Date.now() - finishedAt

    // 재분석: FAILED → finish 재호출 → ANALYZING (다시 실패할 때까지는 기다리지 않는다)
    await requestReanalysis(page, request, tokens.accessToken, sessionId)
    test
      .info()
      .annotations.push(
        { type: 'maxQuestions', description: String(maxQuestions) },
        { type: 'questions', description: observed.map((o) => `Q${o.step}:${o.type}:${o.answerStatus}`).join(', ') },
        { type: 'analysis', description: detail.qaLogs.map((q) => `Q${q.step}:${q.analysisStatus}`).join(', ') },
        { type: 'failedAfterFinishMs', description: String(sinceFinishMs) },
        { type: 'failedScreenAfterFinishMs', description: String(screenVisibleAt - finishedAt) },
        { type: 'pollWaitMs', description: String(waitedMs) },
      )
    console.log(
      `[e2e] ${test
        .info()
        .annotations.map((a) => `${a.type}=${a.description}`)
        .join(' | ')}`,
    )
  },
)
