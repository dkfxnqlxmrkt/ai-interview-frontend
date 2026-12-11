// 서버 LocalDateTime(오프셋 없는 "2026-12-03T11:20:00")을 화면 문자열로 바꾼다.
// 시간대 변환 없이 문자열 그대로 읽는다 (서버·사용자 모두 KST 기준).

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/

/** "2026.12.03" */
export function formatDate(value: string | null | undefined): string {
  const m = value ? LOCAL_DATE_TIME.exec(value) : null
  return m ? `${m[1]}.${m[2]}.${m[3]}` : '-'
}

/** "2026.12.03 11:20" */
export function formatDateTime(value: string | null | undefined): string {
  const m = value ? LOCAL_DATE_TIME.exec(value) : null
  return m ? `${m[1]}.${m[2]}.${m[3]} ${m[4]}:${m[5]}` : '-'
}

/** 두 LocalDateTime 사이 분(올림 없이 반올림). 계산할 수 없으면 null */
export function minutesBetween(from: string | null | undefined, to: string | null | undefined): number | null {
  if (!from || !to) return null
  const start = Date.parse(from)
  const end = Date.parse(to)
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null
  return Math.round((end - start) / 60_000)
}
