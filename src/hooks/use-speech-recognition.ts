import { useCallback, useEffect, useRef, useState } from 'react'
import { getSpeechRecognitionConstructor, type SpeechRecognitionLike } from '@/hooks/speech-recognition'
import { SPEECH_LANG } from '@/lib/interview-config'

/**
 * 음성 인식 상태.
 * - `unsupported`: 브라우저에 SpeechRecognition이 없음
 * - `idle`: 인식하지 않는 중 (active=false 또는 시작 대기)
 * - `listening`: 인식 중
 * - `denied`: 마이크·음성 인식 권한 거부 (not-allowed, service-not-allowed)
 * - `no-microphone`: 마이크를 열 수 없음 (audio-capture)
 * - `error`: 그 외 복구되지 않는 오류 (network 반복, language-not-supported 등)
 */
export type SpeechRecognitionStatus = 'unsupported' | 'idle' | 'listening' | 'denied' | 'no-microphone' | 'error'

type FatalStatus = Extract<SpeechRecognitionStatus, 'denied' | 'no-microphone' | 'error'>

export interface UseSpeechRecognitionOptions {
  /** true인 동안 인식한다. false가 되면 즉시 중단(abort)한다 */
  active: boolean
  /** 값이 바뀌면 인식을 다시 시작하고 누적 텍스트를 initialText로 되돌린다 (질문 전환) */
  resetKey: string | number
  /** 이 문항의 시작 텍스트. 인식 결과를 뒤에 이어 붙인다 (새로고침 전에 보관한 답변) */
  initialText?: string
  lang?: string
}

export interface UseSpeechRecognitionResult {
  supported: boolean
  status: SpeechRecognitionStatus
  /** 확정된 인식 결과 누적 */
  finalText: string
  /** 아직 확정되지 않은 중간 결과 (자막 미리보기) */
  interimText: string
  /** finalText + interimText. 답변 제출 시 이 값을 쓴다 */
  transcript: string
  /** 처음 시작하거나 retry()한 뒤 인식이 실제로 시작(onstart)되기를 기다리는 중 (권한 팝업이 떠 있는 동안 포함) */
  starting: boolean
  /** 오류 상태를 지우고 다시 시작을 시도한다 (권한을 허용한 뒤 버튼으로) */
  retry: () => void
}

/** 브라우저가 인식을 끝낸 뒤(onend) 다시 시작하기까지의 지연 */
const RESTART_DELAY_MS = 250
/** 오류(network 등)로 끝나 결과 없이 연속으로 다시 시작한 횟수가 이를 넘으면 오류로 본다 (무한 재시작 방지) */
const MAX_RESTARTS_WITHOUT_RESULT = 5

const FATAL_ERRORS: Record<string, FatalStatus> = {
  'not-allowed': 'denied',
  'service-not-allowed': 'denied',
  'audio-capture': 'no-microphone',
  'language-not-supported': 'error',
  'bad-grammar': 'error',
}

function joinText(a: string, b: string): string {
  const left = a.trim()
  const right = b.trim()
  if (!left) return right
  if (!right) return left
  return `${left} ${right}`
}

interface TextState {
  key: string | number
  finalText: string
  interimText: string
}

/**
 * Web Speech API 한국어 실시간 STT. (continuous + interimResults)
 *
 * - 브라우저가 침묵·시간 제한으로 인식을 끝내면(onend) active인 동안 다시 시작한다.
 * - active=false, resetKey 변경, 언마운트 시 핸들러를 떼고 abort()한다.
 * - 인식 텍스트는 로그로 남기지 않는다 (답변 원문).
 */
export function useSpeechRecognition({
  active,
  resetKey,
  initialText = '',
  lang = SPEECH_LANG,
}: UseSpeechRecognitionOptions): UseSpeechRecognitionResult {
  const [supported] = useState(() => getSpeechRecognitionConstructor() !== null)
  const [text, setText] = useState<TextState>({ key: resetKey, finalText: initialText, interimText: '' })
  const [listening, setListening] = useState(false)
  const [fatal, setFatal] = useState<FatalStatus | null>(null)
  const [starting, setStarting] = useState(true)
  // 확정 텍스트는 인식 재시작(onend → start) 사이에도 이어 붙여야 하므로 ref에 질문별로 누적한다.
  const committedRef = useRef<{ key: string | number; text: string }>({ key: resetKey, text: initialText })

  useEffect(() => {
    if (!active || fatal !== null) return
    const Ctor = getSpeechRecognitionConstructor()
    if (!Ctor) return

    if (committedRef.current.key !== resetKey) committedRef.current = { key: resetKey, text: initialText }

    let disposed = false
    let stopped = false
    // 오류로 끝난 뒤 결과 없이 연속 재시작한 횟수. 침묵(no-speech)·정상 종료는 세지 않는다
    let restarts = 0
    let lastError: string | null = null
    let restartTimer: number | undefined
    const recognition: SpeechRecognitionLike = new Ctor()
    recognition.lang = lang
    recognition.continuous = true
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    const fail = (status: FatalStatus) => {
      stopped = true
      setListening(false)
      setFatal(status)
    }

    recognition.onstart = () => {
      if (disposed) return
      setListening(true)
      setStarting(false)
    }
    recognition.onresult = (event) => {
      if (disposed) return
      restarts = 0
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        const transcript = result[0]?.transcript ?? ''
        if (result.isFinal) {
          committedRef.current = { key: resetKey, text: joinText(committedRef.current.text, transcript) }
        } else {
          interim = joinText(interim, transcript)
        }
      }
      setText({ key: resetKey, finalText: committedRef.current.text, interimText: interim })
    }
    recognition.onerror = (event) => {
      if (disposed) return
      const status = FATAL_ERRORS[event.error]
      // no-speech·aborted·network 등은 onend에서 다시 시작한다
      if (status) fail(status)
      else lastError = event.error
    }
    recognition.onend = () => {
      if (disposed) return
      setListening(false)
      // 막힌 상태에서는 보이던 중간 결과를 그대로 둔다 (제출하거나 retry()에서 확정한다)
      if (stopped) return
      // 끊긴 시점의 중간 결과는 다시 오지 않으므로 확정 텍스트만 남긴다
      setText({ key: resetKey, finalText: committedRef.current.text, interimText: '' })
      // 말이 없어 끝난 경우(no-speech·정상 종료)는 오래 생각하는 중일 수 있으므로 한도에 세지 않는다
      const errored = lastError !== null && lastError !== 'no-speech' && lastError !== 'aborted'
      lastError = null
      if (errored && ++restarts > MAX_RESTARTS_WITHOUT_RESULT) {
        fail('error')
        return
      }
      restartTimer = window.setTimeout(() => {
        if (disposed) return
        try {
          recognition.start()
        } catch {
          fail('error')
        }
      }, RESTART_DELAY_MS)
    }

    // start()는 이미 시작된 인스턴스가 아니면 예외를 던지지 않는다. 그래도 실패하면 다음 틱에 오류로 바꾼다.
    try {
      recognition.start()
    } catch {
      restartTimer = window.setTimeout(() => {
        if (!disposed) fail('error')
      }, 0)
    }

    return () => {
      disposed = true
      window.clearTimeout(restartTimer)
      recognition.onstart = null
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      try {
        recognition.abort()
      } catch {
        // 이미 끝난 인스턴스
      }
    }
  }, [active, resetKey, initialText, lang, fatal])

  const current = text.key === resetKey ? text : { finalText: initialText, interimText: '' }
  const transcript = joinText(current.finalText, current.interimText)

  const retry = useCallback(() => {
    // 막히기 전의 중간 결과는 다시 오지 않으므로 확정해 이어 붙인다
    committedRef.current = { key: resetKey, text: transcript }
    setText({ key: resetKey, finalText: transcript, interimText: '' })
    setFatal(null)
    setStarting(true)
  }, [resetKey, transcript])

  let status: SpeechRecognitionStatus
  if (!supported) status = 'unsupported'
  else if (fatal !== null) status = fatal
  else if (active && listening) status = 'listening'
  else status = 'idle'

  return {
    supported,
    status,
    finalText: current.finalText,
    interimText: current.interimText,
    transcript,
    starting: starting && fatal === null,
    retry,
  }
}
