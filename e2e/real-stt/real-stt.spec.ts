// real-stt: Google Chrome의 실제 Web Speech API가 가짜 마이크 입력(한국어 음성 wav)을 인식해 답변으로 제출하는지 확인한다.
// 네트워크·Google 음성 서비스에 의존하므로 기본 E2E와 분리한다 (npm run test:e2e:real-stt).
import { existsSync } from 'node:fs'
import { expect, test } from '../fixtures'
import { isSubmitAnswer, startInterview } from '../support/interview'
import { trackSummary } from '../support/media-tracker'
import { REAL_STT_WAV } from '../support/paths'

/** make-answer-wav.sh 문장의 핵심어. 인식 결과는 띄어쓰기·조사가 달라질 수 있어 느슨하게 본다 */
const EXPECTED_KEYWORDS = ['사용자', '경험', '데이터', '분석', '협업', '문제', '해결']
const MIN_KEYWORD_HITS = 4

/**
 * Chrome의 인자 없는 start()는 시스템 기본 마이크를 직접 열어, --use-file-for-fake-audio-capture 파일을 받지 못한다
 * (headless·headed 모두 no-speech). start(MediaStreamTrack)로 가짜 마이크 트랙을 넘기면 파일 음성을 인식한다.
 * 앱 코드는 그대로 두고, 테스트에서만 start()가 가짜 마이크 트랙을 쓰게 감싼다. 인식 자체는 실제 Web Speech API다.
 */
function routeRecognitionToFakeMic() {
  type Recognition = EventTarget & { start: (track?: MediaStreamTrack) => void }
  const w = window as unknown as Record<string, { prototype: Recognition } | undefined>
  const Native = w.SpeechRecognition ?? w.webkitSpeechRecognition
  if (!Native) return
  const nativeStart = Native.prototype.start
  Native.prototype.start = function (this: Recognition, track?: MediaStreamTrack) {
    if (track) return nativeStart.call(this, track)
    // getUserMedia가 새 스트림을 열 때마다 파일을 처음부터 재생한다 (%noloop)
    void navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      const audio = stream.getAudioTracks()[0]
      this.addEventListener('end', () => stream.getTracks().forEach((t) => t.stop()), { once: true })
      nativeStart.call(this, audio)
    })
  }
}

test('실제 음성 인식 결과가 자막과 제출 답변(answerText)에 들어간다', async ({ authedPage: page }) => {
  test.skip(
    !existsSync(REAL_STT_WAV),
    `음성 파일이 없습니다. bash e2e/real-stt/make-answer-wav.sh 로 만드세요 (${REAL_STT_WAV})`,
  )
  await page.addInitScript(routeRecognitionToFakeMic)

  await page.goto('/setup')
  const session = await startInterview(page)

  // 음성 인식 → 자막 표시 → 침묵 자동 제출(202)
  const answered = page.waitForResponse((r) => isSubmitAnswer(r.url(), r.request().method()), { timeout: 90_000 })
  await expect(page.getByTestId('transcript')).toContainText('사용자', { timeout: 30_000 })
  const response = await answered
  expect(response.status()).toBe(202)

  const submitted = response.request().postDataJSON() as { qaLogId: number; answerText: string }
  expect(submitted.qaLogId).toBe(session.question.qaLogId)
  const normalized = submitted.answerText.replace(/\s+/g, '')
  const hits = EXPECTED_KEYWORDS.filter((k) => normalized.includes(k))
  expect(hits.length, `인식된 핵심어: ${hits.join(', ')}`).toBeGreaterThanOrEqual(MIN_KEYWORD_HITS)
  console.log(
    `[e2e:real-stt] keywords=${hits.length}/${EXPECTED_KEYWORDS.length} (${hits.join(',')}) length=${submitted.answerText.length}`,
  )

  // 정리: 면접 종료 → 리포트 이동 → 트랙 정리
  const finishButton = page.getByRole('button', { name: '면접 종료' })
  await expect(finishButton).toBeEnabled({ timeout: 180_000 })
  await finishButton.click()
  await page.getByRole('alertdialog').getByRole('button', { name: '종료하기' }).click()
  await page.waitForURL(`**/report/${session.sessionId}**`, { timeout: 60_000 })
  await expect.poll(async () => (await trackSummary(page)).live, { message: '미디어 트랙 정리' }).toBe(0)
})
