import { describe, expect, it } from 'vitest'
import type { UserResponse } from '@/api/types'
import { buildUpdateRequest, genderLabel, toFormValues } from '@/lib/profile'

const user: UserResponse = {
  userId: 1,
  name: '홍길동',
  email: 'user@example.com',
  phoneNumber: '010-1234-5678',
  birthDate: '1998-03-15',
  gender: 'M',
  role: 'ROLE_USER',
  createdAt: '2026-12-01T10:00:00',
  oauthConnections: [],
  hasPassword: true,
}
const empty: UserResponse = { ...user, phoneNumber: null, birthDate: null, gender: null }
const TODAY = '2026-12-18'

describe('buildUpdateRequest', () => {
  it('바뀌지 않은 항목은 보내지 않는다', () => {
    expect(buildUpdateRequest(user, toFormValues(user), TODAY)).toEqual({ request: {}, errors: {} })
  })

  it('등록된 값을 비우면 null(삭제)로 보낸다', () => {
    const values = { ...toFormValues(user), phoneNumber: ' ', birthDate: '', gender: '' }
    expect(buildUpdateRequest(user, values, TODAY)).toEqual({
      request: { phoneNumber: null, birthDate: null, gender: null },
      errors: {},
    })
  })

  it('원래 비어 있던 항목을 비운 채로 두면 보내지 않는다', () => {
    expect(buildUpdateRequest(empty, toFormValues(empty), TODAY)).toEqual({ request: {}, errors: {} })
  })

  it('성별은 계약 값(M/F)만 보낸다', () => {
    expect(buildUpdateRequest(user, { ...toFormValues(user), gender: 'F' }, TODAY).request).toEqual({ gender: 'F' })
    expect(buildUpdateRequest(user, { ...toFormValues(user), gender: 'X' }, TODAY)).toEqual({
      request: {},
      errors: { gender: '성별을 선택해 주세요.' },
    })
  })

  it('이름은 비울 수 없다', () => {
    expect(buildUpdateRequest(user, { ...toFormValues(user), name: '' }, TODAY).errors).toEqual({
      name: '이름을 입력해 주세요.',
    })
  })
})

describe('genderLabel', () => {
  it('계약 값을 라벨로, null은 미입력으로 보여준다', () => {
    expect(genderLabel('M')).toBe('남성')
    expect(genderLabel('F')).toBe('여성')
    expect(genderLabel(null)).toBe('미입력')
  })
})
