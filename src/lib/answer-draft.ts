// 제출 전 답변을 세션·문항별로 sessionStorage에 임시 보관한다. 새로고침해도 이어서 답변하기 위함이고, 탭을 닫으면 사라진다.
// 저장소를 쓸 수 없으면 조용히 무시한다 (새로고침 복구만 안 된다). 답변 원문은 로그로 남기지 않는다.

const KEY_PREFIX = 'ai-interview.answer.'

function keyOf(sessionId: number, qaLogId: number): string {
  return `${KEY_PREFIX}${sessionId}.${qaLogId}`
}

/** 보관한 답변. 없으면 빈 문자열 */
export function loadAnswerDraft(sessionId: number, qaLogId: number): string {
  try {
    return window.sessionStorage.getItem(keyOf(sessionId, qaLogId)) ?? ''
  } catch {
    return ''
  }
}

export function saveAnswerDraft(sessionId: number, qaLogId: number, answerText: string): void {
  try {
    if (answerText === '') window.sessionStorage.removeItem(keyOf(sessionId, qaLogId))
    else window.sessionStorage.setItem(keyOf(sessionId, qaLogId), answerText)
  } catch {
    // 무시
  }
}

/** 세션의 보관 답변을 모두 지운다. sessionId가 없으면 모든 세션의 것을 지운다 (로그아웃) */
export function clearAnswerDrafts(sessionId?: number): void {
  const prefix = sessionId === undefined ? KEY_PREFIX : `${KEY_PREFIX}${sessionId}.`
  try {
    for (const key of Object.keys(window.sessionStorage)) {
      if (key.startsWith(prefix)) window.sessionStorage.removeItem(key)
    }
  } catch {
    // 무시
  }
}
