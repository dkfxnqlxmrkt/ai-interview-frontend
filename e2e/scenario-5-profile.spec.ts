// 시나리오 5: 계정 설정(/account) 내 프로필 조회·수정과 소셜 연동 표시 (AIS-60, 값 삭제 AIS-66).
// LLM 결과와 무관해 태그 없이 모든 모드에서 돈다.
// - 일반 가입 계정이라 소셜 연동은 "없음"으로 보인다. Google 연동 표시는 실제 OAuth를 돌릴 수 없어 단위 테스트
//   (src/components/account/profile-section.test.tsx)로 검증한다.
// - 전화번호는 계정 사이에 유일해야 해서 실행마다 랜덤으로 만든다.
import { randomInt } from 'node:crypto'
import type { APIRequestContext } from '@playwright/test'
import { expect, test } from './fixtures'
import { API_BASE_URL, login, newTestAccount, signup } from './support/api'

const ME_PATH = '/api/v1/users/me'

function randomPhone(): string {
  const part = () => String(randomInt(0, 10_000)).padStart(4, '0')
  return `010-${part()}-${part()}`
}

async function getMeApi(request: APIRequestContext, accessToken: string) {
  const response = await request.get(`${API_BASE_URL}${ME_PATH}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  expect(response.status()).toBe(200)
  return (await response.json()) as {
    name: string
    phoneNumber: string | null
    birthDate: string | null
    gender: string | null
    oauthConnections: unknown[]
  }
}

test.describe('계정 설정 내 프로필', () => {
  test('프로필을 수정하면 새로고침 뒤에도 바뀐 값이 보이고, 소셜 연동은 없음으로 표시된다', async ({
    authedPage: page,
    request,
    account,
    tokens,
  }) => {
    await page.goto('/account')
    const profile = page.getByRole('region', { name: '내 프로필' })
    const details = profile.getByLabel('프로필 정보')

    // 조회: 가입 때 넣은 이름·이메일, 나머지는 미입력, 소셜 연동 없음
    await expect(details).toContainText(account.name)
    await expect(details).toContainText(account.email)
    await expect(profile.getByText('연동된 소셜 계정이 없습니다.')).toBeVisible()
    expect((await getMeApi(request, tokens.accessToken)).oauthConnections).toEqual([])

    // 수정
    const name = `프로필 ${randomInt(1000, 10_000)}`
    const phone = randomPhone()
    await profile.getByRole('button', { name: '수정' }).click()
    await profile.getByLabel('이름').fill(name)
    await profile.getByLabel('전화번호').fill(phone)
    await profile.getByLabel('생년월일').fill('1995-07-21')
    await profile.getByLabel('성별').selectOption('F')

    const patch = page.waitForResponse((r) => r.request().method() === 'PATCH' && new URL(r.url()).pathname === ME_PATH)
    await profile.getByRole('button', { name: '저장' }).click()
    expect((await patch).status()).toBe(200)
    await expect(page.getByText('프로필을 저장했습니다.')).toBeVisible()
    await expect(details).toContainText(name)
    // 인증 컨텍스트 갱신: 사용자 메뉴의 이름도 바뀐다. 계정 설정은 이 메뉴로 들어온다 (AIS-90)
    await page.getByRole('button', { name: '사용자 메뉴' }).click()
    await expect(page.getByText(`로그인됨 · ${name}`)).toBeVisible()
    await page.getByRole('menuitem', { name: '계정 설정' }).click()
    await expect(page).toHaveURL(/\/account$/)

    // 새로고침(다시 조회)해도 바뀐 값이 보인다
    await page.reload()
    await expect(details).toContainText(name)
    await expect(details).toContainText(phone)
    await expect(details).toContainText('1995.07.21')
    await expect(details).toContainText('여성')
    await expect(profile.getByText('연동된 소셜 계정이 없습니다.')).toBeVisible()

    const saved = await getMeApi(request, tokens.accessToken)
    expect(saved).toMatchObject({ name, phoneNumber: phone, birthDate: '1995-07-21', gender: 'F' })
  })

  test('등록한 전화번호·생년월일·성별을 지우고 저장하면 새로고침 뒤에도 미입력으로 보인다', async ({
    authedPage: page,
    request,
    tokens,
  }) => {
    const registered = await request.patch(`${API_BASE_URL}${ME_PATH}`, {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
      data: { phoneNumber: randomPhone(), birthDate: '1995-07-21', gender: 'M' },
    })
    expect(registered.status()).toBe(200)

    await page.goto('/account')
    const profile = page.getByRole('region', { name: '내 프로필' })
    const details = profile.getByLabel('프로필 정보')
    await expect(details).toContainText('남성')

    await profile.getByRole('button', { name: '수정' }).click()
    await profile.getByLabel('전화번호').fill('')
    await profile.getByLabel('생년월일').fill('')
    await profile.getByLabel('성별').selectOption({ label: '선택 안 함' })

    const patch = page.waitForResponse((r) => r.request().method() === 'PATCH' && new URL(r.url()).pathname === ME_PATH)
    await profile.getByRole('button', { name: '저장' }).click()
    const response = await patch
    expect(response.status()).toBe(200)
    expect(response.request().postDataJSON()).toEqual({ phoneNumber: null, birthDate: null, gender: null })

    await page.reload()
    await expect(details.getByText('미입력')).toHaveCount(3)
    expect(await getMeApi(request, tokens.accessToken)).toMatchObject({
      phoneNumber: null,
      birthDate: null,
      gender: null,
    })
  })

  test('다른 계정이 쓰는 전화번호로 바꾸면 전화번호 필드에 중복 오류가 보이고 값은 바뀌지 않는다', async ({
    authedPage: page,
    request,
    tokens,
  }) => {
    // 다른 계정이 먼저 전화번호를 등록한다
    const other = newTestAccount()
    await signup(request, other)
    const otherTokens = await login(request, other)
    const taken = randomPhone()
    const response = await request.patch(`${API_BASE_URL}${ME_PATH}`, {
      headers: { Authorization: `Bearer ${otherTokens.accessToken}` },
      data: { phoneNumber: taken },
    })
    expect(response.status()).toBe(200)

    await page.goto('/account')
    const profile = page.getByRole('region', { name: '내 프로필' })
    await profile.getByRole('button', { name: '수정' }).click()
    const phone = profile.getByLabel('전화번호')
    await phone.fill(taken)

    const patch = page.waitForResponse((r) => r.request().method() === 'PATCH' && new URL(r.url()).pathname === ME_PATH)
    await profile.getByRole('button', { name: '저장' }).click()
    expect((await patch).status()).toBe(409)
    await expect(phone).toHaveAttribute('aria-invalid', 'true')
    await expect(profile.locator('#profile-phone-error')).toBeVisible()

    expect((await getMeApi(request, tokens.accessToken)).phoneNumber).toBeNull()
  })
})
