// 시나리오 2 (fake 모드): 가짜 SpeechRecognition으로 발화 → 침묵 감지 카운트다운 → 자동 제출(202)
// → 다음 질문(꼬리 질문 배지) → maxQuestions 도달 → 마지막 202 이후 finish → /report/:sessionId → 미디어·STT 정리
// → 문항 채점 완료(analysisStatus COMPLETED)·세션 리포트 완료(COMPLETED)를 Core API로 확인
// → SSE REPORT_READY 알림(벨 배지·메뉴)과 새로고침 없이 뜬 리포트 대시보드(종합 점수·범주·문항)를 확인
// 두 번째 테스트(AIS-80): 종료 확인창 취소, 모든 문항을 빈 답변으로 넘긴 면접은 리포트 없이 NO_ANSWER로 끝난다
// worker가 LLM_PROVIDER=fake라 꼬리 질문·채점·리포트가 매번 같은 결과로 바로 나온다 (support/llm-mode.ts)
import { expect, test } from './fixtures'
import { installFakeSpeechRecognition, runningRecognitions } from './support/fake-speech'
import { getSessionDetail } from './support/api'
import { answerAllQuestions, isFinish, progressLabel, QUESTION_TIMEOUT_MS, startInterview } from './support/interview'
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

test(
  '모든 문항이 빈 면접을 끝내면 리포트 화면과 이력에 답변이 없어 종료됨이 나온다',
  { tag: '@fake' },
  async ({ authedPage: page, request, tokens }) => {
    await page.addInitScript(installFakeSpeechRecognition)
    await page.goto('/setup')
    const { sessionId, maxQuestions } = await startInterview(page)

    // 종료 확인창을 취소하면 면접이 이어진다
    await expect(progressLabel(page, 1, maxQuestions)).toBeVisible()
    const finishButton = page.getByRole('button', { name: '면접 종료' })
    await finishButton.click()
    const finishDialog = page.getByRole('alertdialog', { name: '면접을 종료할까요?' })
    // 포커스: 열리면 취소 버튼, Esc로 닫으면 열었던 버튼 (jsdom에서는 확인할 수 없어 여기서 본다)
    await expect(finishDialog.getByRole('button', { name: '취소' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(finishDialog).toHaveCount(0)
    await expect(finishButton).toBeFocused()

    // 문항마다 답변 없이 제출 → 확인. 마지막 문항 뒤에는 묻지 않고 종료한다
    const finished = page.waitForResponse((r) => isFinish(r.url(), r.request().method()), {
      timeout: maxQuestions * QUESTION_TIMEOUT_MS,
    })
    for (let step = 1; step <= maxQuestions; step++) {
      await expect(progressLabel(page, step, maxQuestions)).toBeVisible({ timeout: QUESTION_TIMEOUT_MS })
      await page.getByRole('button', { name: /답변 제출 후/ }).click()
      const skipDialog = page.getByRole('alertdialog', { name: '답변 없이 넘어갈까요?' })
      await skipDialog.getByRole('button', { name: '넘어가기' }).click()
      await expect(skipDialog).toHaveCount(0)
    }
    const finish = await finished
    expect(finish.status(), 'finish는 202').toBe(202)
    expect(await finish.json()).toEqual({ sessionId, status: 'NO_ANSWER' })

    await page.waitForURL(`**/report/${sessionId}`)
    await expect(page.getByRole('heading', { name: '답변이 없어 종료됨' })).toBeVisible()
    await expect(page.getByRole('button', { name: /다시 분석/ })).toHaveCount(0)
    const detail = await getSessionDetail(request, tokens.accessToken, sessionId)
    expect(detail.status).toBe('NO_ANSWER')
    expect(detail.qaLogs).toHaveLength(maxQuestions)

    await page.getByRole('link', { name: '면접 이력 보기' }).click()
    await page.waitForURL('**/history')
    const row = page.getByRole('list', { name: '면접 이력' }).getByRole('link')
    await expect(row).toHaveAttribute('href', `/report/${sessionId}`)
    await expect(row).toContainText('답변이 없어 종료됨')
  },
)
