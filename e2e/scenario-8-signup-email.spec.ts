// 시나리오 8 (모든 모드, AIS-84): 회원가입 이메일 인증(Mailpit에서 코드 읽기) → 가입 → 대기실,
// Google 계정 연결 비밀번호 확인 화면(/oauth2/callback?linkToken=)
// Google 실제 로그인은 자동화할 수 없어 linkToken 화면만 확인한다: 없는 토큰은 실제 backend로, 연결 성공은 API 응답을 바꿔서
import { expect, test } from './fixtures'
import { newTestAccount } from './support/api'
import { readVerificationCode } from './support/mailpit'

test('회원가입: 메일로 받은 6자리 코드로 이메일을 인증하고 가입하면 대기실로 간다', async ({ page, request }) => {
  const account = newTestAccount()
  await page.goto('/login')
  await page.getByRole('tab', { name: '회원가입' }).click()
  await page.getByLabel('이름').fill(account.name)
  await page.getByLabel('아이디').fill(account.loginId)
  await page.getByLabel('비밀번호', { exact: true }).fill(account.password)
  const passwordConfirm = page.getByLabel('비밀번호 확인', { exact: true })
  await passwordConfirm.fill(`${account.password}x`)
  await page.getByLabel('이메일').fill(account.email)

  const signupButton = page.getByRole('button', { name: '가입하기', exact: true })
  await expect(signupButton).toBeDisabled()

  const sent = page.waitForResponse((r) => r.url().endsWith('/api/v1/auth/email-verifications'))
  await page.getByRole('button', { name: '인증 코드 받기' }).click()
  expect((await sent).status()).toBe(204)
  // 재발송은 60초 동안 막힌다
  await expect(page.getByRole('button', { name: /다시 받기 \(\d+초\)/ })).toBeDisabled()
  await expect(page.getByText(/남은 시간 \d+:\d{2}/)).toBeVisible()

  // 틀린 코드는 입력란 아래에 안내한다
  const code = await readVerificationCode(request, account.email)
  const wrong = code === '000000' ? '111111' : '000000'
  await page.getByLabel('인증 코드').fill(wrong)
  await page.getByRole('button', { name: '확인', exact: true }).click()
  await expect(page.getByText('인증 코드가 올바르지 않습니다. 다시 확인해 주세요.')).toBeVisible()

  await page.getByLabel('인증 코드').fill(code)
  await page.getByRole('button', { name: '확인', exact: true }).click()
  await expect(page.getByText('인증 완료')).toBeVisible()

  // 비밀번호 확인이 다르면 인증을 마쳐도 가입할 수 없다 (AIS-90)
  await expect(page.getByText('비밀번호가 일치하지 않습니다.')).toBeVisible()
  await expect(signupButton).toBeDisabled()
  await passwordConfirm.fill(account.password)
  await expect(signupButton).toBeEnabled()
  const signedUp = page.waitForResponse((r) => r.url().endsWith('/api/v1/auth/signup'))
  await signupButton.click()
  expect((await signedUp).status()).toBe(201)
  await page.waitForURL('**/setup')
  await expect(page.getByRole('heading', { name: '면접 설정 및 장비 점검' })).toBeVisible()
})

test('회원가입: 이미 가입된 이메일은 코드를 보내지 않고 로그인으로 안내한다', async ({ page, account }) => {
  await page.goto('/login')
  await page.getByRole('tab', { name: '회원가입' }).click()
  await page.getByLabel('이메일').fill(account.email)
  await page.getByRole('button', { name: '인증 코드 받기' }).click()
  await expect(page.getByText(/이미 가입된 이메일입니다/)).toBeVisible()
  await page.getByRole('button', { name: '로그인하기' }).click()
  await expect(page.getByRole('tab', { name: '로그인' })).toHaveAttribute('aria-selected', 'true')
})

test('Google 계정 연결: 없는 연결 토큰은 Google 로그인을 다시 하라고 안내한다', async ({ page }) => {
  await page.goto('/oauth2/callback?linkToken=e2e-not-a-real-token')
  await expect(page.getByRole('heading', { name: 'Google 계정 연결' })).toBeVisible()
  await page.getByLabel('기존 계정 비밀번호').fill('password1!')
  const linked = page.waitForResponse((r) => r.url().endsWith('/api/v1/auth/oauth2/link'))
  await page.getByRole('button', { name: '연결하고 로그인' }).click()
  expect((await linked).status()).toBe(401)
  await page.waitForURL('**/login?error=INVALID_OAUTH2_LINK_TOKEN')
  await expect(page.getByText('Google 계정 연결 시간이 지났습니다. Google로 다시 로그인해 주세요.')).toBeVisible()
})

test('Google 계정 연결: 비밀번호 확인이 성공하면 로그인해 대기실로 간다 (연결 API 응답만 바꿈)', async ({
  page,
  account,
  tokens,
}) => {
  // 실제 linkToken은 Google 로그인에서만 나온다. 연결 API 응답을 이 계정의 실제 토큰으로 바꿔 이후 흐름(프로필 조회)은 실제 backend로 확인한다
  let body: unknown
  await page.route('**/api/v1/auth/oauth2/link', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    body = route.request().postDataJSON()
    // 실제 응답(401 INVALID_OAUTH2_LINK_TOKEN)의 CORS 헤더는 그대로 두고 상태·본문만 바꾼다
    const response = await route.fetch()
    await route.fulfill({ response, status: 200, json: { ...tokens, tokenType: 'Bearer', expiresIn: 1800 } })
  })
  await page.goto('/oauth2/callback?linkToken=e2e-link-token')
  await page.getByLabel('기존 계정 비밀번호').fill(account.password)
  await page.getByRole('button', { name: '연결하고 로그인' }).click()
  await page.waitForURL('**/setup')
  await expect(page.getByRole('heading', { name: '면접 설정 및 장비 점검' })).toBeVisible()
  expect(body).toEqual({ linkToken: 'e2e-link-token', password: account.password, rememberMe: false })
})
