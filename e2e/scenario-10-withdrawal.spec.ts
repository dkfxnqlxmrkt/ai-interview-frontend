// 시나리오 10 (모든 모드, AIS-87): 계정 설정 회원 탈퇴 → 다른 탭까지 로그아웃 → 로그인 불가 → 같은 아이디·이메일로 재가입
import { expect, test } from './fixtures'
import { API_BASE_URL, login, signup } from './support/api'

test('회원 탈퇴: 비밀번호를 확인하고 탈퇴하면 로그인할 수 없고 같은 이메일로 다시 가입할 수 있다', async ({
  authedPage: page,
  request,
  account,
}) => {
  await page.goto('/account')
  await expect(page.getByRole('button', { name: '회원 탈퇴' })).toBeVisible()
  const otherTab = await page.context().newPage()
  await otherTab.goto('/account')
  await expect(otherTab.getByRole('button', { name: '회원 탈퇴' })).toBeVisible()

  await page.getByRole('button', { name: '회원 탈퇴' }).click()
  const dialog = page.getByRole('alertdialog', { name: '정말 탈퇴할까요?' })
  await dialog.getByLabel('현재 비밀번호').fill('wrong-password')
  await dialog.getByRole('button', { name: '탈퇴하기' }).click()
  await expect(dialog.getByText('현재 비밀번호가 올바르지 않습니다.')).toBeVisible()

  await dialog.getByLabel('현재 비밀번호').fill(account.password)
  const withdrawn = page.waitForResponse((r) => r.url().endsWith('/api/v1/users/me/withdrawal'))
  await dialog.getByRole('button', { name: '탈퇴하기' }).click()
  expect((await withdrawn).status()).toBe(204)
  await page.waitForURL('**/login')
  await expect(page.getByText('회원 탈퇴가 끝났습니다.')).toBeVisible()
  await otherTab.waitForURL('**/login')

  const rejected = await request.post(`${API_BASE_URL}/api/v1/auth/login`, {
    data: { loginId: account.loginId, password: account.password },
  })
  expect(rejected.status()).toBe(401)

  await signup(request, account)
  await login(request, account)
})
