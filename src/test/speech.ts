// Web Speech API(SpeechRecognition) 가짜 구현. jsdom에는 없다.
import { vi } from 'vitest'
import type {
  SpeechRecognitionErrorEventLike,
  SpeechRecognitionEventLike,
  SpeechRecognitionLike,
} from '@/hooks/speech-recognition'

export class FakeSpeechRecognition implements SpeechRecognitionLike {
  static instances: FakeSpeechRecognition[] = []
  /** true면 start()해도 onstart를 부르지 않는다 (권한 팝업이 떠 있는 상황) */
  static holdStart = false

  lang = ''
  continuous = false
  interimResults = false
  maxAlternatives = 1
  onstart: (() => void) | null = null
  onresult: ((event: SpeechRecognitionEventLike) => void) | null = null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null = null
  onend: (() => void) | null = null
  running = false

  constructor() {
    FakeSpeechRecognition.instances.push(this)
  }

  start = vi.fn(() => {
    this.running = true
    if (!FakeSpeechRecognition.holdStart) this.onstart?.()
  })

  stop = vi.fn(() => {
    this.running = false
    this.onend?.()
  })

  abort = vi.fn(() => {
    this.running = false
  })

  /** 인식 결과를 보낸다. results는 이번 세션의 전체 결과 목록, resultIndex는 바뀐 첫 위치 */
  emitResult(results: Array<{ transcript: string; isFinal: boolean }>, resultIndex = 0) {
    const list = results.map((r) => Object.assign([{ transcript: r.transcript }], { isFinal: r.isFinal }))
    this.onresult?.({ resultIndex, results: list as unknown as SpeechRecognitionEventLike['results'] })
  }

  emitError(error: string) {
    this.onerror?.({ error })
  }

  /** 브라우저가 인식을 끝낸 상황 (침묵·시간 제한) */
  emitEnd() {
    this.running = false
    this.onend?.()
  }
}

/** 가장 최근에 만든 인식 인스턴스 */
export function latestRecognition(): FakeSpeechRecognition {
  const instance = FakeSpeechRecognition.instances.at(-1)
  if (!instance) throw new Error('SpeechRecognition 인스턴스가 없습니다')
  return instance
}

export function installSpeechRecognition() {
  FakeSpeechRecognition.instances = []
  FakeSpeechRecognition.holdStart = false
  Object.defineProperty(window, 'SpeechRecognition', {
    configurable: true,
    writable: true,
    value: FakeSpeechRecognition,
  })
}

export function uninstallSpeechRecognition() {
  FakeSpeechRecognition.instances = []
  FakeSpeechRecognition.holdStart = false
  Reflect.deleteProperty(window, 'SpeechRecognition')
  Reflect.deleteProperty(window, 'webkitSpeechRecognition')
}
