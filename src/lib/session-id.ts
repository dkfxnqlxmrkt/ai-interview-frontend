/** 경로 파라미터 `:sessionId`를 양의 정수로 바꾼다. 형식이 틀리면 null */
export function parseSessionId(raw: string | undefined): number | null {
  if (raw === undefined || !/^[1-9]\d*$/.test(raw)) return null
  const id = Number(raw)
  return Number.isSafeInteger(id) ? id : null
}
