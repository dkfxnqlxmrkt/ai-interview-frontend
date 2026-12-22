// Mailpit(로컬 메일 수신, AIS-84)에서 인증 코드(가입·아이디 찾기·비밀번호 재설정)를 읽는다.
// k3d E2E Job은 E2E_MAILPIT_URL=http://mailpit.app.svc:8025, 호스트에서는 infra compose 기본 http://localhost:8025
// (k3d를 호스트에서 볼 때는 http://mail.localhost:8081).
import type { APIRequestContext } from '@playwright/test'

export const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025'

/** backend 인증 메일 제목 (3-2 문서 1-6·1-8). 같은 주소에 여러 메일이 오므로 제목으로 고른다 */
export const MAIL_SUBJECTS = {
  signup: '[AI 면접] 가입 인증 코드',
  findLoginId: '[AI 면접] 아이디 찾기 인증 코드',
  resetPassword: '[AI 면접] 비밀번호 재설정 인증 코드',
} as const

/** backend 인증 메일 본문 한 줄 `인증 코드: 123456` (3-2 문서 1-6) */
const CODE_PATTERN = /인증 코드: (\d{6})/

type SearchResult = { messages: { ID: string }[] }
type Message = { Text: string }

/**
 * 받는 사람이 email이고 제목이 subject인 최신 메일에서 6자리 코드를 읽는다.
 * 메일은 응답 뒤 비동기로 오므로(아이디 찾기·재설정) 닿을 때까지 다시 찾는다.
 * 테스트마다 새 이메일을 쓰므로(재요청 60초 제한) 같은 제목의 메일은 보통 하나다.
 */
export async function readVerificationCode(
  request: APIRequestContext,
  email: string,
  subject: string = MAIL_SUBJECTS.signup,
  timeoutMs = 15_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const search = await request.get(`${MAILPIT_URL}/api/v1/search`, {
      params: { query: `to:"${email}" subject:"${subject}"` },
    })
    if (!search.ok()) throw new Error(`Mailpit 검색 실패: ${search.status()} (${MAILPIT_URL})`)
    // 검색 결과는 최신 메일이 먼저다
    const latest = ((await search.json()) as SearchResult).messages[0]
    if (latest) {
      const message = await request.get(`${MAILPIT_URL}/api/v1/message/${latest.ID}`)
      if (!message.ok()) throw new Error(`Mailpit 메일 조회 실패: ${message.status()}`)
      const match = CODE_PATTERN.exec(((await message.json()) as Message).Text)
      if (!match) throw new Error('인증 메일 본문에서 6자리 코드를 찾지 못했다')
      return match[1]
    }
    if (Date.now() > deadline) {
      throw new Error(`Mailpit에 ${email} 앞으로 온 "${subject}" 메일이 없다 (${MAILPIT_URL})`)
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}
