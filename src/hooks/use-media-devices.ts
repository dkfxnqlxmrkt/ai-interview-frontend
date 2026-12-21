import { useCallback, useEffect, useRef, useState } from 'react'
import {
  classifyMediaError,
  findMissingInputKinds,
  hasLiveTrack,
  isGetUserMediaSupported,
  stopStream,
  type MediaKind,
} from '@/hooks/browser-media'

/**
 * 미디어 장치 상태.
 * - `idle`: 요청 전이거나 `stop()`으로 정지함
 * - `requesting`: 권한 프롬프트 대기 중
 * - `ready`: 스트림 획득 (카메라·마이크 모두)
 * - `denied`: 권한 거부 (NotAllowedError, SecurityError)
 * - `not-found`: 장치 없음 (NotFoundError, OverconstrainedError). 어느 쪽인지는 `missingKinds`
 * - `in-use`: 다른 앱이 장치를 사용 중 (NotReadableError)
 * - `unsupported`: getUserMedia 미지원 브라우저 또는 비보안 컨텍스트(http)
 * - `disconnected`: 사용 중 장치가 분리되거나 트랙이 끝남. 어느 쪽인지는 `hasVideo`/`hasAudio`
 * - `error`: 그 외 오류
 */
export type MediaDevicesStatus =
  'idle' | 'requesting' | 'ready' | 'denied' | 'not-found' | 'in-use' | 'unsupported' | 'disconnected' | 'error'

export interface UseMediaDevicesOptions {
  /** 마운트 시 바로 요청할지. 기본 true. false면 `retry()`로 시작한다. */
  autoStart?: boolean
  /** 영상 제약 조건. 기본 true. 첫 렌더링 값만 쓴다. */
  video?: boolean | MediaTrackConstraints
  /** 음성 제약 조건. 기본 true. 첫 렌더링 값만 쓴다. */
  audio?: boolean | MediaTrackConstraints
}

export interface UseMediaDevicesResult {
  status: MediaDevicesStatus
  /** `ready`(또는 일부 트랙이 끝난 `disconnected`, `reconnect()` 중·실패)일 때의 스트림. 그 외 null */
  stream: MediaStream | null
  /** 살아 있는 영상 트랙이 있는지 */
  hasVideo: boolean
  /** 살아 있는 음성 트랙이 있는지 */
  hasAudio: boolean
  /** `not-found`일 때 연결되지 않은 장치 종류. 판별할 수 없으면 빈 배열 */
  missingKinds: MediaKind[]
  /** 실패 시 원본 에러 이름(DOMException.name). 화면 표시용이 아니라 진단용 */
  errorName: string | null
  /** 기존 스트림을 정지하고 다시 요청한다. 권한 허용 후 "다시 시도" 버튼에 연결한다 */
  retry: () => void
  /** 끊긴 장치만 다시 요청해 이어 붙인다. 살아 있는 트랙은 멈추지 않고, 실패해도 유지한다 (면접 화면 "다시 연결") */
  reconnect: () => void
  /** 모든 트랙을 정지하고 `idle`로 돌아간다 */
  stop: () => void
}

interface State {
  status: MediaDevicesStatus
  stream: MediaStream | null
  hasVideo: boolean
  hasAudio: boolean
  missingKinds: MediaKind[]
  errorName: string | null
}

const EMPTY: Omit<State, 'status'> = {
  stream: null,
  hasVideo: false,
  hasAudio: false,
  missingKinds: [],
  errorName: null,
}

function initialState(autoStart: boolean): State {
  if (!isGetUserMediaSupported()) return { ...EMPTY, status: 'unsupported' }
  return { ...EMPTY, status: autoStart ? 'requesting' : 'idle' }
}

/**
 * 카메라·마이크 스트림을 얻고 상태를 관리한다. (대기실 장비 점검, 면접 화면 미리보기)
 *
 * - 언마운트 시 모든 트랙을 정지한다.
 * - 요청 중 언마운트·재요청되면 늦게 도착한 스트림은 즉시 정지한다. (StrictMode 이중 effect 포함)
 * - 장치 분리로 트랙이 끝나면 `disconnected`로 바뀐다.
 */
export function useMediaDevices(options: UseMediaDevicesOptions = {}): UseMediaDevicesResult {
  const [config] = useState(() => ({
    autoStart: options.autoStart ?? true,
    constraints: { video: options.video ?? true, audio: options.audio ?? true } satisfies MediaStreamConstraints,
  }))
  const [state, setState] = useState<State>(() => initialState(config.autoStart))

  // 현재 유효한 요청 번호. 값이 바뀌면 진행 중이던 요청 결과는 버린다.
  const requestIdRef = useRef(0)
  const streamRef = useRef<MediaStream | null>(null)
  const detachEndedRef = useRef<(() => void) | null>(null)

  /** 현재 스트림과 트랙 리스너를 정리한다. 상태는 바꾸지 않는다. */
  const release = useCallback(() => {
    detachEndedRef.current?.()
    detachEndedRef.current = null
    stopStream(streamRef.current)
    streamRef.current = null
  }, [])

  /** 진행 중 요청을 무효화하고 현재 스트림을 정리한다. */
  const cancel = useCallback(() => {
    requestIdRef.current++
    release()
  }, [release])

  /**
   * 살아 있는 트랙이 없는 종류만 요청해 현재 스트림에 합친다. (`retry`·마운트는 스트림이 없는 상태라 모두 요청한다)
   * 첫 setState가 await 뒤에 일어나므로 effect에서 바로 호출해도 된다.
   * 호출 전에 상태를 `requesting`으로 두는 것은 호출자 몫이다.
   */
  const acquire = useCallback(async () => {
    const requestId = ++requestIdRef.current

    let acquired: MediaStream
    try {
      acquired = await navigator.mediaDevices.getUserMedia({
        video: !hasLiveTrack(streamRef.current, 'video') && config.constraints.video,
        audio: !hasLiveTrack(streamRef.current, 'audio') && config.constraints.audio,
      })
    } catch (error) {
      if (requestId !== requestIdRef.current) return
      const status = classifyMediaError(error)
      const missingKinds = status === 'not-found' ? await findMissingInputKinds() : []
      if (requestId !== requestIdRef.current) return
      setState({
        status,
        stream: streamRef.current,
        hasVideo: hasLiveTrack(streamRef.current, 'video'),
        hasAudio: hasLiveTrack(streamRef.current, 'audio'),
        missingKinds,
        errorName: error instanceof Error || error instanceof DOMException ? error.name : null,
      })
      return
    }

    // 기다리는 동안 언마운트·재요청·stop()이 일어났으면 받은 스트림을 바로 정지한다.
    if (requestId !== requestIdRef.current) {
      stopStream(acquired)
      return
    }

    const kept = streamRef.current?.getTracks().filter((track) => track.readyState === 'live') ?? []
    const stream = kept.length > 0 ? new MediaStream([...kept, ...acquired.getTracks()]) : acquired
    detachEndedRef.current?.()
    streamRef.current = stream

    // 장치 분리 등으로 트랙이 끝나면 상태에 반영한다. (track.stop() 호출로는 ended가 발생하지 않는다)
    const onEnded = () => {
      if (streamRef.current !== stream) return
      setState((prev) => ({
        ...prev,
        // 다시 연결하는 중이면 그 결과가 상태를 정한다
        status: prev.status === 'requesting' ? 'requesting' : 'disconnected',
        hasVideo: hasLiveTrack(stream, 'video'),
        hasAudio: hasLiveTrack(stream, 'audio'),
      }))
    }
    const tracks = stream.getTracks()
    tracks.forEach((track) => track.addEventListener('ended', onEnded))
    detachEndedRef.current = () => tracks.forEach((track) => track.removeEventListener('ended', onEnded))

    setState({
      ...EMPTY,
      status: 'ready',
      stream,
      hasVideo: hasLiveTrack(stream, 'video'),
      hasAudio: hasLiveTrack(stream, 'audio'),
    })
  }, [config])

  const retry = useCallback(() => {
    if (!isGetUserMediaSupported()) {
      setState({ ...EMPTY, status: 'unsupported' })
      return
    }
    release()
    setState({ ...EMPTY, status: 'requesting' })
    void acquire()
  }, [acquire, release])

  const reconnect = useCallback(() => {
    if (!isGetUserMediaSupported()) return
    setState((prev) => ({ ...prev, status: 'requesting' }))
    void acquire()
  }, [acquire])

  const stop = useCallback(() => {
    cancel()
    setState((prev) => ({ ...EMPTY, status: prev.status === 'unsupported' ? 'unsupported' : 'idle' }))
  }, [cancel])

  useEffect(() => {
    // 초기 상태가 이미 requesting(또는 unsupported)이므로 여기서는 상태를 바꾸지 않고 요청만 한다.
    if (config.autoStart && isGetUserMediaSupported()) void acquire()
    return () => {
      // 진행 중 요청을 무효화하고 트랙을 정지한다.
      cancel()
    }
  }, [config, acquire, cancel])

  return {
    status: state.status,
    stream: state.stream,
    hasVideo: state.hasVideo,
    hasAudio: state.hasAudio,
    missingKinds: state.missingKinds,
    errorName: state.errorName,
    retry,
    reconnect,
    stop,
  }
}
