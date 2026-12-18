// 내 프로필(3-2 문서 1-5) 표시 라벨과 수정 폼 검증. 검증 규칙은 backend UpdateRequest와 같게 둔다.
import type { Gender, UpdateUserRequest, UserResponse } from '@/api/types'

export const PROFILE_FIELDS = ['name', 'phoneNumber', 'birthDate', 'gender'] as const
export type ProfileField = (typeof PROFILE_FIELDS)[number]

/** 폼 입력값. 비어 있으면 '' */
export type ProfileFormValues = Record<ProfileField, string>
export type ProfileFieldErrors = Partial<Record<ProfileField, string>>

export const NAME_MAX_LENGTH = 100
const PHONE_PATTERN = /^[0-9-]{9,20}$/
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** 성별 선택지 (계약 값) */
export const GENDER_OPTIONS: readonly { value: Gender; label: string }[] = [
  { value: 'M', label: '남성' },
  { value: 'F', label: '여성' },
]

export function genderLabel(gender: Gender | null): string {
  return GENDER_OPTIONS.find((o) => o.value === gender)?.label ?? '미입력'
}

function isGender(value: string): value is Gender {
  return GENDER_OPTIONS.some((o) => o.value === value)
}

const PROVIDER_LABEL: Record<string, string> = {
  GOOGLE: 'Google',
}

export function providerLabel(provider: string): string {
  return PROVIDER_LABEL[provider] ?? provider
}

/** "1998-03-15" → "1998.03.15" */
export function formatBirthDate(value: string | null): string {
  if (value === null || !DATE_PATTERN.test(value)) return '미입력'
  return value.replaceAll('-', '.')
}

/** 오늘(사용자 기기 기준) "YYYY-MM-DD" */
export function todayLocalDate(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function toFormValues(user: UserResponse): ProfileFormValues {
  return {
    name: user.name,
    phoneNumber: user.phoneNumber ?? '',
    birthDate: user.birthDate ?? '',
    gender: user.gender ?? '',
  }
}

/**
 * 폼 값을 검증하고, 바뀐 항목만 담은 PATCH 요청(JSON Merge Patch)을 만든다.
 * - 바뀌지 않은 항목은 빼고, 등록된 값을 비우면 null(삭제)로 보낸다.
 * - errors가 비어 있지 않으면 요청하지 않는다. request가 빈 객체면 바뀐 것이 없다.
 */
export function buildUpdateRequest(
  user: UserResponse,
  values: ProfileFormValues,
  today: string = todayLocalDate(),
): { request: UpdateUserRequest; errors: ProfileFieldErrors } {
  const errors: ProfileFieldErrors = {}
  const request: UpdateUserRequest = {}

  const name = values.name.trim()
  if (name.length === 0) errors.name = '이름을 입력해 주세요.'
  else if (name.length > NAME_MAX_LENGTH) errors.name = `이름은 ${NAME_MAX_LENGTH}자 이하로 입력해 주세요.`
  else if (name !== user.name) request.name = name

  const phone = values.phoneNumber.trim()
  if (phone === '') {
    if (user.phoneNumber !== null) request.phoneNumber = null
  } else if (!PHONE_PATTERN.test(phone)) {
    errors.phoneNumber = '전화번호는 숫자와 -로 9~20자 입력해 주세요.'
  } else if (phone !== user.phoneNumber) {
    request.phoneNumber = phone
  }

  const birthDate = values.birthDate
  if (birthDate === '') {
    if (user.birthDate !== null) request.birthDate = null
  } else if (!DATE_PATTERN.test(birthDate) || Number.isNaN(Date.parse(birthDate))) {
    errors.birthDate = '생년월일을 YYYY-MM-DD 형식으로 입력해 주세요.'
  } else if (birthDate >= today) {
    errors.birthDate = '생년월일은 오늘 이전 날짜여야 합니다.'
  } else if (birthDate !== user.birthDate) {
    request.birthDate = birthDate
  }

  const gender = values.gender
  if (gender === '') {
    if (user.gender !== null) request.gender = null
  } else if (!isGender(gender)) {
    errors.gender = '성별을 선택해 주세요.'
  } else if (gender !== user.gender) {
    request.gender = gender
  }

  return { request, errors }
}

export function isProfileField(field: string): field is ProfileField {
  return (PROFILE_FIELDS as readonly string[]).includes(field)
}
