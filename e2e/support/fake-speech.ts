// 가짜 Web Speech API. page.addInitScript(installFakeSpeechRecognition)로 앱보다 먼저 주입하고,
// 테스트가 speak()로 중간·최종 인식 결과를 흘려보낸 뒤 멈춘다(침묵). 앱 코드에는 테스트용 분기를 두지 않는다.
import type { Page } from '@playwright/test'

type FakeResult = { isFinal: boolean; length: 1; 0: { transcript: string; confidence: number } }

type FakeRecognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  running: boolean
  emit: (transcript: string, isFinal: boolean) => void
  fail: (error: string) => void
}

type FakeSpeechWindow = Window & {
  __fakeStt?: {
    instances: FakeRecognition[]
    /** 지금 듣고 있는(start 후 stop·abort 전) 인스턴스 */
    active: () => FakeRecognition | null
  }
}

/** addInitScript로 직렬화되어 브라우저에서 실행된다. 바깥 변수를 참조하지 않는다 */
export function installFakeSpeechRecognition() {
  const instances: FakeRecognition[] = []

  class FakeSpeechRecognition extends EventTarget {
    lang = ''
    continuous = false
    interimResults = false
    maxAlternatives = 1
    onstart: (() => void) | null = null
    onresult: ((event: unknown) => void) | null = null
    onerror: ((event: unknown) => void) | null = null
    onend: (() => void) | null = null
    running = false
    private results: FakeResult[] = []

    constructor() {
      super()
      instances.push(this)
    }

    start() {
      if (this.running) throw new DOMException('recognition has already started', 'InvalidStateError')
      this.running = true
      this.results = []
      setTimeout(() => {
        if (this.running) this.onstart?.()
      }, 0)
    }

    stop() {
      this.finish()
    }

    abort() {
      this.finish()
    }

    /** 인식 결과 이벤트. 확정 전 결과는 같은 자리에서 갱신되고, 확정되면 다음 결과가 새 자리를 쓴다 */
    emit(transcript: string, isFinal: boolean) {
      if (!this.running) throw new Error('fake SpeechRecognition is not running')
      const last = this.results.at(-1)
      const index = last && !last.isFinal ? this.results.length - 1 : this.results.length
      this.results[index] = { isFinal, length: 1, 0: { transcript, confidence: 0.9 } }
      const results = Object.assign([...this.results], { item: (i: number) => this.results[i] })
      this.onresult?.({ resultIndex: index, results })
    }

    /** 오류 이벤트 뒤 인식이 끝난다 (예: not-allowed) */
    fail(error: string) {
      this.onerror?.({ error })
      this.finish()
    }

    private finish() {
      if (!this.running) return
      this.running = false
      setTimeout(() => this.onend?.(), 0)
    }
  }

  const w = window as unknown as FakeSpeechWindow & Record<string, unknown>
  w.SpeechRecognition = FakeSpeechRecognition
  w.webkitSpeechRecognition = FakeSpeechRecognition
  w.__fakeStt = {
    instances,
    active: () => instances.filter((r) => r.running).at(-1) ?? null,
  }
}

/** 음성 인식 API가 없는 브라우저를 흉내 낸다. page.addInitScript로 주입한다 */
export function removeSpeechRecognition() {
  const w = window as unknown as Record<string, unknown>
  w.SpeechRecognition = undefined
  w.webkitSpeechRecognition = undefined
}

/** 듣고 있는 인식을 오류로 끝낸다 (not-allowed: 권한 차단) */
export async function failRecognition(page: Page, error: string) {
  await waitForListening(page)
  await page.evaluate((e) => (window as FakeSpeechWindow).__fakeStt?.active()?.fail(e), error)
}

/** 듣고 있는 인스턴스가 생길 때까지 기다린다 (답변 단계 진입) */
export async function waitForListening(page: Page) {
  await page.waitForFunction(() => (window as FakeSpeechWindow).__fakeStt?.active() != null)
}

/**
 * 발화를 흘려보낸다: 단어를 하나씩 늘린 중간 결과 → 최종 결과. 그 뒤에는 아무것도 보내지 않는다(침묵).
 * 반환값은 인식 인스턴스의 lang (ko-KR 확인용).
 */
export async function speak(page: Page, sentence: string, { stepMs = 150 } = {}): Promise<string> {
  await waitForListening(page)
  const words = sentence.split(' ')
  for (let i = 1; i <= words.length; i++) {
    const partial = words.slice(0, i).join(' ')
    await page.evaluate(
      ([text, isFinal]) => {
        const recognition = (window as FakeSpeechWindow).__fakeStt?.active()
        if (!recognition) throw new Error('듣고 있는 SpeechRecognition이 없습니다')
        recognition.emit(text, isFinal)
      },
      [partial, i === words.length] as const,
    )
    await page.waitForTimeout(stepMs)
  }
  return page.evaluate(() => (window as FakeSpeechWindow).__fakeStt?.active()?.lang ?? '')
}

/** 아직 듣고 있는 인식 인스턴스 수 (화면을 떠난 뒤 0이어야 한다) */
export async function runningRecognitions(page: Page): Promise<number> {
  return page.evaluate(() => (window as FakeSpeechWindow).__fakeStt?.instances.filter((r) => r.running).length ?? 0)
}
