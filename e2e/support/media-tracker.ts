// getUserMedia로 얻은 스트림을 기록해, 화면을 떠난 뒤 트랙이 모두 정지(ended)됐는지 검사한다.
// SPA 화면 전환은 문서를 다시 불러오지 않으므로 기록이 유지된다. (새로고침하면 초기화)
import type { Page } from '@playwright/test'

type MediaTrackerWindow = Window & { __e2eMedia?: { streams: MediaStream[] } }

/** page.addInitScript로 주입한다. 앱 코드보다 먼저 실행된다 */
export function installMediaTracker() {
  const w = window as MediaTrackerWindow
  const media = { streams: [] as MediaStream[] }
  w.__e2eMedia = media
  const devices = navigator.mediaDevices
  if (!devices?.getUserMedia) return
  const original = devices.getUserMedia.bind(devices)
  devices.getUserMedia = async (constraints?: MediaStreamConstraints) => {
    const stream = await original(constraints)
    media.streams.push(stream)
    return stream
  }
}

/** 장치가 분리된 것처럼 해당 종류의 살아 있는 트랙을 끝낸다 (stop()만으로는 ended 이벤트가 나지 않는다) */
export async function endTracks(page: Page, kind: 'video' | 'audio') {
  await page.evaluate((k) => {
    const streams = (window as MediaTrackerWindow).__e2eMedia?.streams ?? []
    for (const track of streams.flatMap((s) => s.getTracks())) {
      if (track.kind !== k || track.readyState !== 'live') continue
      track.stop()
      track.dispatchEvent(new Event('ended'))
    }
  }, kind)
}

export type TrackSummary = { total: number; live: number; kinds: string[] }

export async function trackSummary(page: Page): Promise<TrackSummary> {
  return page.evaluate(() => {
    const streams = (window as MediaTrackerWindow).__e2eMedia?.streams ?? []
    const tracks = streams.flatMap((s) => s.getTracks())
    return {
      total: tracks.length,
      live: tracks.filter((t) => t.readyState === 'live').length,
      kinds: tracks.map((t) => `${t.kind}:${t.readyState}`),
    }
  })
}
