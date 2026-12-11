// 공용 fixture. 시나리오 파일은 '@playwright/test' 대신 이 모듈의 test·expect를 쓴다.
// - account: 실행(테스트)마다 새로 가입한 계정
// - authedPage: API로 로그인한 뒤 Refresh Token을 앱 저장소에 넣은 페이지. 앱이 시작할 때 refresh → getMe로 로그인 상태를 복구한다
// - 모든 page에 getUserMedia 기록기(media-tracker)를 주입한다
import { test as base, expect, type Page } from '@playwright/test'
import { login, newTestAccount, REFRESH_TOKEN_KEY, signup, type TestAccount } from './support/api'
import { installMediaTracker } from './support/media-tracker'

type Fixtures = {
  account: TestAccount
  authedPage: Page
}

export const test = base.extend<Fixtures>({
  page: async ({ page }, use) => {
    await page.addInitScript(installMediaTracker)
    await use(page)
  },

  account: async ({ request }, use) => {
    const account = newTestAccount()
    await signup(request, account)
    await use(account)
  },

  authedPage: async ({ page, request, account }, use) => {
    const tokens = await login(request, account)
    // 앱 token-store 방식 그대로: Access Token은 메모리, Refresh Token은 localStorage.
    // Rotation으로 앱이 새 토큰을 저장한 뒤에는 덮어쓰지 않도록, 비어 있을 때만 넣는다.
    await page.addInitScript(
      ([key, value]) => {
        if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value)
      },
      [REFRESH_TOKEN_KEY, tokens.refreshToken] as const,
    )
    await use(page)
  },
})

export { expect }
