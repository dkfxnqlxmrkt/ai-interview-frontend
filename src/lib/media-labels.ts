import type { MediaKind } from '@/hooks/browser-media'

const KIND_LABEL: Record<MediaKind, string> = { video: '카메라', audio: '마이크' }

export function kindsText(kinds: readonly MediaKind[]): string {
  if (kinds.length === 0) return '카메라 또는 마이크'
  return kinds.map((k) => KIND_LABEL[k]).join('와 ')
}

/** 끊어진(또는 없는) 장치 종류 */
export function lostKinds(hasVideo: boolean, hasAudio: boolean): MediaKind[] {
  const kinds: MediaKind[] = []
  if (!hasVideo) kinds.push('video')
  if (!hasAudio) kinds.push('audio')
  return kinds
}
