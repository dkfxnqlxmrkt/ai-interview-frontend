// 브라우저 미디어 API 가짜 구현 (jsdom에는 mediaDevices·AudioContext·video.play가 없다)
import { vi } from 'vitest'

export type FakeTrack = MediaStreamTrack & { stop: ReturnType<typeof vi.fn> }

export function createFakeTrack(kind: 'video' | 'audio'): FakeTrack {
  const target = new EventTarget()
  const track = {
    kind,
    readyState: 'live',
    stop: vi.fn(() => {
      track.readyState = 'ended'
    }),
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  }
  return track as unknown as FakeTrack
}

export type FakeStream = MediaStream & { tracks: FakeTrack[] }

export function createFakeStream(kinds: Array<'video' | 'audio'> = ['video', 'audio']): FakeStream {
  return fakeStreamOf(kinds.map(createFakeTrack))
}

function fakeStreamOf(tracks: FakeTrack[]): FakeStream {
  return {
    tracks,
    getTracks: () => tracks,
    getVideoTracks: () => tracks.filter((t) => t.kind === 'video'),
    getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'),
  } as unknown as FakeStream
}

/** 장치 분리·권한 회수로 해당 종류 트랙이 끝난 상황 */
export function endTrack(stream: FakeStream, kind: 'video' | 'audio') {
  const track = stream.tracks.find((t) => t.kind === kind && t.readyState === 'live')
  if (!track) throw new Error(`살아 있는 ${kind} 트랙이 없습니다`)
  Object.assign(track, { readyState: 'ended' })
  track.dispatchEvent(new Event('ended'))
}

/** `new MediaStream(tracks)` 가짜 (jsdom에는 없다) */
export function installMediaStream() {
  Object.defineProperty(window, 'MediaStream', {
    configurable: true,
    writable: true,
    value: function MediaStream(tracks: FakeTrack[]) {
      return fakeStreamOf(tracks)
    },
  })
}

export function domError(name: string): DOMException {
  return new DOMException('fake', name)
}

type GetUserMedia = (constraints?: MediaStreamConstraints) => Promise<MediaStream>

/** navigator.mediaDevices를 가짜로 바꾼다. undefined면 mediaDevices 자체를 제거(비보안 컨텍스트) */
export function installMediaDevices(getUserMedia: GetUserMedia | undefined, devices: MediaDeviceInfo[] = []) {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    writable: true,
    value: getUserMedia ? { getUserMedia, enumerateDevices: vi.fn(async () => devices) } : undefined,
  })
}

export function uninstallMediaDevices() {
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, writable: true, value: undefined })
}

/** 조작 가능한 Promise. 권한 프롬프트가 아직 응답 안 된 상황을 만든다 */
export function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** AudioContext 가짜 (레벨은 항상 0) */
export class FakeAudioContext {
  state: AudioContextState = 'running'
  sampleRate = 48000
  createMediaStreamSource() {
    return { connect: vi.fn(), disconnect: vi.fn() }
  }
  createAnalyser() {
    return {
      fftSize: 0,
      frequencyBinCount: 512,
      smoothingTimeConstant: 0,
      minDecibels: 0,
      maxDecibels: 0,
      connect: vi.fn(),
      disconnect: vi.fn(),
      getByteFrequencyData: vi.fn(),
      getFloatTimeDomainData: vi.fn(),
    }
  }
  resume = vi.fn(async () => {})
  close = vi.fn(async () => {
    this.state = 'closed'
  })
}

export function installAudioContext() {
  Object.defineProperty(window, 'AudioContext', { configurable: true, writable: true, value: FakeAudioContext })
}

/** jsdom에는 HTMLMediaElement.play가 구현되어 있지 않다 */
export function installMediaElementStubs() {
  Object.defineProperty(HTMLMediaElement.prototype, 'play', {
    configurable: true,
    writable: true,
    value: vi.fn(async () => {}),
  })
}
