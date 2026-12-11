// 브라우저 미디어 API 지원 여부 판별과 에러 분류. 훅에서만 쓰는 순수 함수 모음.

/** getUserMedia 실패 원인 분류. 화면은 이 값으로 안내 문구를 고른다. */
export type MediaErrorStatus = 'denied' | 'not-found' | 'in-use' | 'error'

/** 미디어 종류. 장치 없음 판별 결과에 쓴다. */
export type MediaKind = 'video' | 'audio'

type AudioContextConstructor = typeof AudioContext

/** `navigator.mediaDevices.getUserMedia`를 쓸 수 있는지. 비보안 컨텍스트(http)에서는 mediaDevices 자체가 없다. */
export function isGetUserMediaSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function'
}

/** AudioContext 생성자(구형 Safari의 webkitAudioContext 포함). 없으면 null. */
export function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null
  const w = window as Window & { AudioContext?: AudioContextConstructor; webkitAudioContext?: AudioContextConstructor }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}

/** getUserMedia 예외를 화면 상태로 분류한다. */
export function classifyMediaError(error: unknown): MediaErrorStatus {
  const name = error instanceof Error || error instanceof DOMException ? error.name : ''
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'PermissionDeniedError': // 구형 Chrome
      return 'denied'
    case 'NotFoundError':
    case 'OverconstrainedError':
    case 'DevicesNotFoundError': // 구형 Chrome
      return 'not-found'
    case 'NotReadableError':
    case 'TrackStartError': // 구형 Chrome
    case 'AbortError': // Firefox: 장치를 열지 못한 경우
      return 'in-use'
    default:
      return 'error'
  }
}

/**
 * 연결된 입력 장치 중 없는 종류를 찾는다. 권한 프롬프트를 띄우지 않는다.
 * 권한이 없으면 label은 비지만 kind는 나오므로 장치 유무 판별에는 충분하다.
 * enumerateDevices를 못 쓰면 빈 배열(판별 불가)을 돌려준다.
 */
export async function findMissingInputKinds(): Promise<MediaKind[]> {
  if (typeof navigator.mediaDevices?.enumerateDevices !== 'function') return []
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    const missing: MediaKind[] = []
    if (!devices.some((d) => d.kind === 'videoinput')) missing.push('video')
    if (!devices.some((d) => d.kind === 'audioinput')) missing.push('audio')
    return missing
  } catch {
    return []
  }
}

/** 스트림의 모든 트랙을 정지한다. 정지해야 카메라 표시등이 꺼진다. */
export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((track) => track.stop())
}

/** 종료되지 않은 해당 종류 트랙이 있는지. */
export function hasLiveTrack(stream: MediaStream | null, kind: MediaKind): boolean {
  if (!stream) return false
  const tracks = kind === 'video' ? stream.getVideoTracks() : stream.getAudioTracks()
  return tracks.some((track) => track.readyState === 'live')
}
