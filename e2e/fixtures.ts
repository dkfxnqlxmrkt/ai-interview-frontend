// 공용 fixture. 시나리오 파일은 '@playwright/test' 대신 이 모듈의 test·expect를 쓴다.
// - account: 실행(테스트)마다 새로 가입한 계정
// - tokens: account로 API 로그인한 토큰. accessToken은 세션 상태 조회(support/report.ts)에 쓴다
// - authedPage: API로 로그인해 받은 Refresh Token 쿠키를 브라우저에 넣은 페이지. 앱이 시작할 때 refresh → getMe로 로그인 상태를 복구한다
// - accountCleanup: 테스트가 끝나면(실패 포함) 만든 계정을 탈퇴 API로 지운다 (AIS-87)
// - 모든 page에 getUserMedia 기록기(media-tracker)를 주입한다
import { test as base, expect, type Page } from '@playwright/test'
import {
  login,
  newTestAccount,
  refreshCookie,
  signup,
  withdrawCreatedAccounts,
  type TestAccount,
  type Tokens,
} from './support/api'
import { installMediaTracker } from './support/media-tracker'

type Fixtures = {
  accountCleanup: void
  account: TestAccount
  tokens: Tokens
  authedPage: Page
}

export const test = base.extend<Fixtures>({
  // auto라 가장 먼저 준비되고 page·context가 닫힌 뒤 정리한다. timeout을 따로 둬 테스트 제한 시간을 쓰지 않는다
  accountCleanup: [
    async ({ request }, use) => {
      await use()
      await withdrawCreatedAccounts(request)
    },
    { auto: true, timeout: 90_000 },
  ],

  page: async ({ page }, use) => {
    await page.addInitScript(installMediaTracker)
    await use(page)
  },

  account: async ({ request }, use) => {
    const account = newTestAccount()
    await signup(request, account)
    await use(account)
  },

  tokens: async ({ request, account }, use) => {
    await use(await login(request, account))
  },

  authedPage: async ({ page, tokens, baseURL }, use) => {
    // 앱 주소(같은 출처 /api)에 HttpOnly 쿠키로 넣는다. 이후 Rotation은 브라우저가 쿠키를 바꾼다
    await page.context().addCookies([refreshCookie(tokens.refreshToken, baseURL)])
    await use(page)
  },
})

export { expect }
