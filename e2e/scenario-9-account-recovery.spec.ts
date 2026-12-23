// 시나리오 9 (모든 모드, AIS-85): 아이디 찾기, 비밀번호 재설정 후 새 비밀번호로 로그인,
// 계정 설정 비밀번호 변경 후 다시 로그인. 코드는 Mailpit에서 제목으로 골라 읽는다(같은 주소에 가입 메일이 먼저 와 있다)
import { randomBytes } from 'node:crypto'
import { expect, test } from './fixtures'
import { API_BASE_URL, login, REFRESH_COOKIE_NAME } from './support/api'
import { MAIL_SUBJECTS, readVerificationCode } from './support/mailpit'

const newPassword = () => randomBytes(18).toString('base64url')

test('아이디 찾기: 메일 코드로 확인하면 아이디를 보여주고 로그인 탭에 채운다', async ({ page, request, account }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: '아이디 찾기', exact: true }).click()
  await page.getByLabel('이메일').fill(account.email)
  const sent = page.waitForResponse((r) => r.url().endsWith('/api/v1/auth/login-id-recovery'))
  await page.getByRole('button', { name: '인증 코드 받기' }).click()
  expect((await sent).status()).toBe(204)
  await expect(page.getByText(/가입된 이메일이면 인증 코드를 보냈습니다/)).toBeVisible()

  const code = await readVerificationCode(request, account.email, MAIL_SUBJECTS.findLoginId)
  await page.getByLabel('인증 코드').fill(code)
  await page.getByRole('button', { name: '확인', exact: true }).click()
  await expect(page.getByText(account.loginId, { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '로그인하기', exact: true }).click()
  await expect(page.getByLabel('아이디')).toHaveValue(account.loginId)
})

test('비밀번호 찾기: 메일 코드로 확인하고 새 비밀번호를 정하면 새 비밀번호로만 로그인된다', async ({
  page,
  request,
  account,
}) => {
  const password = newPassword()
  await page.goto('/login')
  await page.getByRole('button', { name: '비밀번호 찾기', exact: true }).click()
  await page.getByLabel('아이디').fill(account.loginId)
  await page.getByLabel('이메일').fill(account.email)
  await page.getByRole('button', { name: '인증 코드 받기' }).click()
  await expect(page.getByText(/아이디와 이메일이 맞으면 인증 코드를 보냈습니다/)).toBeVisible()

  const code = await readVerificationCode(request, account.email, MAIL_SUBJECTS.resetPassword)
  await page.getByLabel('인증 코드').fill(code)
  await page.getByRole('button', { name: '확인', exact: true }).click()
  await page.getByLabel('새 비밀번호', { exact: true }).fill(password)
  await page.getByLabel('새 비밀번호 확인', { exact: true }).fill(password)
  const completed = page.waitForResponse((r) => r.url().endsWith('/api/v1/auth/password-reset/complete'))
  await page.getByRole('button', { name: '비밀번호 바꾸기' }).click()
  expect((await completed).status()).toBe(204)
  await expect(page.getByText(/비밀번호를 바꿨습니다. 다른 기기에서도 로그아웃됩니다/)).toBeVisible()

  // 이전 비밀번호는 더 이상 쓸 수 없다
  const old = await request.post(`${API_BASE_URL}/api/v1/auth/login`, {
    data: { loginId: account.loginId, password: account.password },
  })
  expect(old.status()).toBe(401)
  account.password = password

  await expect(page.getByLabel('아이디')).toHaveValue(account.loginId)
  await page.getByLabel('비밀번호', { exact: true }).fill(password)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await page.waitForURL('**/setup')
})

test('계정 설정 비밀번호 변경: 바꾸면 로그아웃되고 새 비밀번호로 다시 로그인한다', async ({
  authedPage: page,
  request,
  account,
}) => {
  const password = newPassword()
  // 다른 기기의 로그인 (authedPage의 토큰은 앱이 회전시키므로 따로 받는다)
  const otherDevice = await login(request, account)
  await page.goto('/account')
  await page.getByRole('button', { name: '비밀번호 변경' }).click()
  const form = page.getByRole('form', { name: '비밀번호 변경' })
  await form.getByLabel('현재 비밀번호', { exact: true }).fill(account.password)
  await form.getByLabel('새 비밀번호', { exact: true }).fill(password)
  await form.getByLabel('새 비밀번호 확인', { exact: true }).fill(password)
  const changed = page.waitForResponse((r) => r.url().endsWith('/api/v1/users/me/password'))
  await form.getByRole('button', { name: '비밀번호 바꾸기' }).click()
  expect((await changed).status()).toBe(204)
  account.password = password

  await page.waitForURL('**/login')
  await expect(page.getByText('비밀번호가 바뀌어 다시 로그인해 주세요.')).toBeVisible()
  // 다른 기기의 Refresh Token도 폐기됐다
  const refreshed = await request.post(`${API_BASE_URL}/api/v1/auth/refresh`, {
    headers: { Cookie: `${REFRESH_COOKIE_NAME}=${otherDevice.refreshToken}` },
  })
  expect(refreshed.ok()).toBe(false)

  await page.getByLabel('아이디').fill(account.loginId)
  await page.getByLabel('비밀번호', { exact: true }).fill(password)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  // 가려던 계정 설정으로 돌아온다
  await page.waitForURL('**/account')
})
