import { apiFetch } from '@/api/client'
import type { ChangePasswordRequest, UpdateUserRequest, UserResponse } from '@/api/types'

/** 내 프로필 조회 (ROLE_USER) */
export function getMe(options: { signal?: AbortSignal } = {}): Promise<UserResponse> {
  return apiFetch<UserResponse>('/api/v1/users/me', { signal: options.signal })
}

/** 내 프로필 수정 (ROLE_USER). 보낸 항목만 바뀐다. 400 INVALID_INPUT, 409 DUPLICATE_PHONE_NUMBER */
export function updateMe(request: UpdateUserRequest): Promise<UserResponse> {
  return apiFetch<UserResponse>('/api/v1/users/me', { method: 'PATCH', body: request })
}

/**
 * 비밀번호 변경 (204, 3-2 문서 1-8). 성공하면 현재 기기를 포함해 모든 Refresh Token이 폐기된다.
 * 실패: INVALID_CURRENT_PASSWORD·INVALID_INPUT(400, 토큰 갱신을 타지 않는다), ACCOUNT_LOCKED(423), PASSWORD_NOT_SET(409)
 */
export function changePassword(request: ChangePasswordRequest): Promise<void> {
  return apiFetch<void>('/api/v1/users/me/password', { method: 'PUT', body: request })
}
