import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getAudioContextConstructor } from '@/hooks/browser-media'

export interface UseAudioLevelOptions {
  /** 막대 수. 기본 24 (MicLevelBars와 같음) */
  bars?: number
  /** 측정 간격(ms). 기본 100. 백그라운드 탭에서도 동작하도록 rAF 대신 setInterval을 쓴다 */
  intervalMs?: number
}

export interface UseAudioLevelResult {
  /** 막대별 레벨 0~1 (길이 = bars). 음성 대역(약 80Hz~4kHz)을 막대 수로 나눈 주파수 크기 */
  levels: number[]
  /** 전체 입력 레벨 0~1. RMS를 -60dB~0dB 범위로 정규화한 값 (단일 미터 표시용) */
  level: number
  /** 원시 RMS 0~1 (시간 영역 샘플 제곱평균제곱근). 침묵 감지 임계값 비교용 */
  rms: number
  /**
   * AudioContext가 자동재생 정책으로 멈춰 있는지.
   * true면 사용자 클릭 핸들러에서 `resume()`을 호출해야 레벨이 움직인다.
   */
  suspended: boolean
  /** 멈춘 AudioContext를 다시 시작한다. 사용자 제스처(클릭) 안에서 호출한다 */
  resume: () => void
}

const DEFAULT_BARS = 24
const DEFAULT_INTERVAL_MS = 100
const MIN_FREQ_HZ = 80
const MAX_FREQ_HZ = 4000
const MIN_DB = -60

interface Measurement {
  /** 이 측정값이 속한 스트림. 현재 stream과 다르면 버린다 */
  stream: MediaStream
  levels: number[]
  level: number
  rms: number
  suspended: boolean
}

function zeros(length: number): number[] {
  return Array.from({ length }, () => 0)
}

/**
 * 마이크 스트림의 입력 레벨을 측정한다. (대기실 레벨 미터, 면접 화면 침묵 감지)
 *
 * - stream이 null이거나 오디오 트랙이 없거나 AudioContext 미지원이면 0 레벨을 돌려준다.
 * - stream 변경·언마운트 시 타이머 해제, source/analyser disconnect, AudioContext close를 한다.
 * - 스피커로 출력하지 않는다(destination에 연결하지 않음 → 하울링 없음).
 */
export function useAudioLevel(stream: MediaStream | null, options: UseAudioLevelOptions = {}): UseAudioLevelResult {
  const bars = Math.max(1, Math.floor(options.bars ?? DEFAULT_BARS))
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS

  const [measurement, setMeasurement] = useState<Measurement | null>(null)
  const contextRef = useRef<AudioContext | null>(null)
  // 측정값이 없을 때 돌려줄 0 배열. 렌더링마다 새 배열을 만들지 않는다.
  const idleLevels = useMemo(() => zeros(bars), [bars])

  useEffect(() => {
    if (!stream || stream.getAudioTracks().length === 0) return
    const AudioContextCtor = getAudioContextConstructor()
    if (!AudioContextCtor) return

    let context: AudioContext
    let source: MediaStreamAudioSourceNode
    let analyser: AnalyserNode
    try {
      context = new AudioContextCtor()
      source = context.createMediaStreamSource(stream)
      analyser = context.createAnalyser()
    } catch {
      // 오디오 그래프를 만들 수 없으면 0 레벨로 둔다.
      return
    }
    analyser.fftSize = 1024
    analyser.smoothingTimeConstant = 0.6
    analyser.minDecibels = -90
    analyser.maxDecibels = -10
    source.connect(analyser)
    contextRef.current = context

    // 음성 대역 주파수 bin 범위를 막대 수로 나눈다.
    const binHz = context.sampleRate / analyser.fftSize
    const firstBin = Math.max(1, Math.floor(MIN_FREQ_HZ / binHz))
    const lastBin = Math.min(analyser.frequencyBinCount - 1, Math.ceil(MAX_FREQ_HZ / binHz))
    const span = Math.max(1, lastBin - firstBin + 1)

    const freqData = new Uint8Array(analyser.frequencyBinCount)
    const timeData = new Float32Array(analyser.fftSize)

    const measure = () => {
      analyser.getByteFrequencyData(freqData)
      analyser.getFloatTimeDomainData(timeData)

      const levels = zeros(bars)
      for (let i = 0; i < bars; i++) {
        const start = firstBin + Math.floor((i * span) / bars)
        const end = Math.max(start + 1, firstBin + Math.floor(((i + 1) * span) / bars))
        let sum = 0
        for (let b = start; b < end; b++) sum += freqData[b] ?? 0
        levels[i] = Math.min(1, sum / (end - start) / 255)
      }

      let squares = 0
      for (const sample of timeData) squares += sample * sample
      const rms = Math.sqrt(squares / timeData.length)
      const db = rms > 0 ? 20 * Math.log10(rms) : -Infinity
      const level = Math.min(1, Math.max(0, (db - MIN_DB) / -MIN_DB))

      setMeasurement({ stream, levels, level, rms, suspended: context.state === 'suspended' })
    }

    // 자동재생 정책으로 suspended면 재개를 시도한다. 실패해도 suspended 값으로 화면이 안내할 수 있다.
    if (context.state === 'suspended') void context.resume().catch(() => {})

    const timer = window.setInterval(measure, intervalMs)

    return () => {
      window.clearInterval(timer)
      source.disconnect()
      analyser.disconnect()
      if (contextRef.current === context) contextRef.current = null
      if (context.state !== 'closed') void context.close().catch(() => {})
    }
  }, [stream, bars, intervalMs])

  const resume = useCallback(() => {
    const context = contextRef.current
    if (context && context.state === 'suspended') void context.resume().catch(() => {})
  }, [])

  // 현재 stream·막대 수와 맞는 측정값만 쓴다. (stream이 바뀌거나 없어지면 0 레벨)
  if (!stream || !measurement || measurement.stream !== stream || measurement.levels.length !== bars) {
    return { levels: idleLevels, level: 0, rms: 0, suspended: false, resume }
  }
  return {
    levels: measurement.levels,
    level: measurement.level,
    rms: measurement.rms,
    suspended: measurement.suspended,
    resume,
  }
}
