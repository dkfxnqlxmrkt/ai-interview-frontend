// 시나리오 2 (AIS-25 완료 확인): 가짜 SpeechRecognition으로 발화 → 침묵 감지 카운트다운 → 자동 제출(202)
// → 다음 질문(꼬리 질문 배지) → maxQuestions 도달 → 마지막 202 이후 finish → /report/:sessionId → 미디어·STT 정리
import { SILENCE_TIMEOUT_SEC } from '../src/lib/interview-config'
import { expect, test } from './fixtures'
import { installFakeSpeechRecognition, runningRecognitions, speak } from './support/fake-speech'
import {
  expectQuestionShown,
  isFinish,
  isNextQuestion,
  isSubmitAnswer,
  QUESTION_TIMEOUT_MS,
  startInterview,
  type Question,
} from './support/interview'
import { trackSummary } from './support/media-tracker'

const ANSWERS = [
  '저는 사용자 경험을 개선하기 위해 로그 데이터를 분석하고 팀원들과 협업해 문제를 해결했습니다',
  '장애가 발생했을 때 원인을 빠르게 찾기 위해 모니터링 지표와 로그를 함께 확인했습니다',
  '코드 리뷰에서 받은 의견을 정리해 팀 규칙으로 만들고 테스트를 추가했습니다',
  '일정이 촉박할 때는 우선순위를 다시 정하고 이해관계자와 범위를 조정했습니다',
  '새로운 기술을 배울 때는 작은 예제를 만들어 보고 문서로 정리해 공유했습니다',
]

type NetworkEvent =
  | { seq: number; kind: 'answer-202'; status: number; qaLogId: number; answerText: string }
  | { seq: number; kind: 'finish-request' }

test('가짜 STT 발화로 침묵 자동 제출을 반복해 면접을 끝내고 리포트로 이동한다', async ({ authedPage: page }) => {
  await page.addInitScript(installFakeSpeechRecognition)

  // 네트워크 순서 기록: 답변 응답(202)과 finish 요청
  const events: NetworkEvent[] = []
  let seq = 0
  page.on('response', (response) => {
    const request = response.request()
    if (!isSubmitAnswer(response.url(), request.method())) return
    const body = request.postDataJSON() as { qaLogId: number; answerText: string }
    events.push({ seq: ++seq, kind: 'answer-202', status: response.status(), ...body })
  })
  page.on('request', (request) => {
    if (isFinish(request.url(), request.method())) events.push({ seq: ++seq, kind: 'finish-request' })
  })

  await page.goto('/setup')
  await expect(page.getByRole('heading', { name: '면접 설정 및 장비 점검' })).toBeVisible()
  const session = await startInterview(page)
  const { sessionId, maxQuestions } = session

  let question: Question = session.question
  const observed: { step: number; type: string; answerStatus: number }[] = []

  for (let step = 1; step <= maxQuestions; step++) {
    expect(question.step).toBe(step)
    await expectQuestionShown(page, question, maxQuestions)

    const answerText = ANSWERS[(step - 1) % ANSWERS.length]
    const answered = page.waitForResponse((r) => isSubmitAnswer(r.url(), r.request().method()))
    const next =
      step < maxQuestions
        ? page.waitForResponse((r) => isNextQuestion(r.url(), r.request().method()), { timeout: QUESTION_TIMEOUT_MS })
        : null

    // 발화: 중간 결과는 자막에 회색으로, 최종 결과는 확정 텍스트로 표시된다
    const lang = await speak(page, answerText)
    expect(lang).toBe('ko-KR')
    await expect(page.getByTestId('transcript')).toHaveText(answerText)

    // 침묵 → 카운트다운 표시 → 자동 제출 (SILENCE_TIMEOUT_SEC 뒤)
    await expect(page.getByText(/침묵 감지 · \d초 후 자동 제출/)).toBeVisible({ timeout: SILENCE_TIMEOUT_SEC * 1000 })
    const answerResponse = await answered
    expect(answerResponse.status(), `Q${step} 답변 제출은 202`).toBe(202)
    const submitted = answerResponse.request().postDataJSON() as {
      qaLogId: number
      answerText: string
      answerTimeSec: number
    }
    expect(submitted.qaLogId).toBe(question.qaLogId)
    expect(submitted.answerText).toBe(answerText)
    expect(submitted.answerTimeSec).toBeGreaterThanOrEqual(SILENCE_TIMEOUT_SEC)
    observed.push({ step, type: question.questionType, answerStatus: answerResponse.status() })

    if (next) {
      const nextResponse = await next
      expect(nextResponse.status(), `Q${step + 1} 출제는 200`).toBe(200)
      question = (await nextResponse.json()) as Question
    }
  }

  // 마지막 답변 202 뒤에 finish가 자동 호출되고 리포트로 이동한다
  await page.waitForURL(`**/report/${sessionId}**`, { timeout: 60_000 })

  const answers = events.filter((e) => e.kind === 'answer-202')
  const finishes = events.filter((e) => e.kind === 'finish-request')
  expect(answers, '문항마다 한 번씩 제출').toHaveLength(maxQuestions)
  expect(new Set(answers.map((a) => a.qaLogId)).size, '같은 문항 중복 제출 없음').toBe(maxQuestions)
  expect(finishes, 'finish는 한 번').toHaveLength(1)
  expect(finishes[0].seq, 'finish 요청은 마지막 답변 202 이후').toBeGreaterThan(answers.at(-1)!.seq)

  // 화면을 떠나면 카메라·마이크 트랙과 음성 인식이 정리된다
  await expect.poll(async () => (await trackSummary(page)).live, { message: '미디어 트랙 정리' }).toBe(0)
  expect(await runningRecognitions(page)).toBe(0)

  const followUps = observed.filter((o) => o.type === 'FOLLOW_UP').length
  test
    .info()
    .annotations.push(
      { type: 'maxQuestions', description: String(maxQuestions) },
      { type: 'questions', description: observed.map((o) => `Q${o.step}:${o.type}:${o.answerStatus}`).join(', ') },
      { type: 'followUps', description: String(followUps) },
      { type: 'order', description: events.map((e) => `${e.seq}:${e.kind}`).join(' → ') },
    )
  // 관찰 결과 요약 (답변 원문·토큰은 남기지 않는다)
  console.log(
    `[e2e] ${test
      .info()
      .annotations.map((a) => `${a.type}=${a.description}`)
      .join(' | ')}`,
  )
})
