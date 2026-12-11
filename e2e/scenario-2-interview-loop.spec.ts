// 시나리오 2 (fake 모드): 가짜 SpeechRecognition으로 발화 → 침묵 감지 카운트다운 → 자동 제출(202)
// → 다음 질문(꼬리 질문 배지) → maxQuestions 도달 → 마지막 202 이후 finish → /report/:sessionId → 미디어·STT 정리
// → 문항 채점 완료(analysisStatus COMPLETED)·세션 리포트 완료(COMPLETED)를 Core API로 확인
// → SSE REPORT_READY 알림(벨 배지·메뉴)과 새로고침 없이 뜬 리포트 대시보드(종합 점수·범주·문항)를 확인
// worker가 LLM_PROVIDER=fake라 꼬리 질문·채점·리포트가 매번 같은 결과로 바로 나온다 (support/llm-mode.ts)
import { expect, test } from './fixtures'
import { installFakeSpeechRecognition, runningRecognitions } from './support/fake-speech'
import { answerAllQuestions, startInterview } from './support/interview'
import { trackSummary } from './support/media-tracker'
import { expectReportOutcome } from './support/report'

/** fake 리포트는 수 초 안에 끝난다 */
const REPORT_TIMEOUT_MS = 60_000

test(
  '가짜 STT 발화로 꼬리 질문을 거쳐 면접을 끝내고 채점·리포트가 완료된다',
  { tag: '@fake' },
  async ({ authedPage: page, request, tokens }) => {
    await page.addInitScript(installFakeSpeechRecognition)

    await page.goto('/setup')
    await expect(page.getByRole('heading', { name: '면접 설정 및 장비 점검' })).toBeVisible()
    const session = await startInterview(page)
    const { sessionId, maxQuestions } = session
    expect(maxQuestions, '꼬리 질문이 나오려면 2문항 이상').toBeGreaterThanOrEqual(2)

    const { observed, events, finishedAt } = await answerAllQuestions(page, session)

    // 꼬리 질문: 첫 본질문에 답하면 worker 정책(직전 MAIN·무응답 아님·본질문 최소 개수 충족)상 Q2는 꼬리 질문이다.
    // answerAllQuestions가 FOLLOW_UP 문항마다 [꼬리 질문] 배지 표시를 확인한다
    expect(observed[1].type, 'Q2는 꼬리 질문 (fake 모드)').toBe('FOLLOW_UP')
    expect(
      observed.every((o, i) => i === 0 || o.type === 'MAIN' || observed[i - 1].type === 'MAIN'),
      '꼬리 질문 연속 없음',
    ).toBe(true)

    // 네트워크 순서: 문항마다 한 번 제출, finish는 마지막 답변 202 뒤에 한 번
    const answers = events.filter((e) => e.kind === 'answer-202')
    const finishes = events.filter((e) => e.kind === 'finish-request')
    expect(answers, '문항마다 한 번씩 제출').toHaveLength(maxQuestions)
    expect(new Set(answers.map((a) => a.qaLogId)).size, '같은 문항 중복 제출 없음').toBe(maxQuestions)
    expect(finishes, 'finish는 한 번').toHaveLength(1)
    expect(finishes[0].seq, 'finish 요청은 마지막 답변 202 이후').toBeGreaterThan(answers.at(-1)!.seq)

    // 화면을 떠나면 카메라·마이크 트랙과 음성 인식이 정리된다
    await expect.poll(async () => (await trackSummary(page)).live, { message: '미디어 트랙 정리' }).toBe(0)
    expect(await runningRecognitions(page)).toBe(0)

    // 채점·리포트: 세션이 COMPLETED가 되고, 제출한 모든 문항의 채점이 끝난다. 화면은 대시보드로 바뀐다
    const { detail, waitedMs, screenVisibleAt } = await expectReportOutcome(
      page,
      request,
      tokens.accessToken,
      sessionId,
      'COMPLETED',
      {
        timeoutMs: REPORT_TIMEOUT_MS,
      },
    )
    expect(detail.qaLogs.map((q) => q.qaLogId).sort()).toEqual(observed.map((o) => o.qaLogId).sort())
    for (const qa of detail.qaLogs) {
      expect(qa.analysisStatus, `Q${qa.step} 채점 완료`).toBe('COMPLETED')
    }

    test
      .info()
      .annotations.push(
        { type: 'maxQuestions', description: String(maxQuestions) },
        { type: 'questions', description: observed.map((o) => `Q${o.step}:${o.type}:${o.answerStatus}`).join(', ') },
        { type: 'order', description: events.map((e) => `${e.seq}:${e.kind}`).join(' → ') },
        { type: 'reportWaitMs', description: String(waitedMs) },
        { type: 'dashboardAfterFinishMs', description: String(screenVisibleAt - finishedAt) },
      )
    // 관찰 결과 요약 (답변 원문·토큰은 남기지 않는다)
    console.log(
      `[e2e] ${test
        .info()
        .annotations.map((a) => `${a.type}=${a.description}`)
        .join(' | ')}`,
    )
  },
)
