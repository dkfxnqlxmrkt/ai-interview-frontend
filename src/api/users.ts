import { apiFetch } from '@/api/client'
import type { UpdateUserRequest, UserResponse } from '@/api/types'

/** 내 프로필 조회 (ROLE_USER) */
export function getMe(options: { signal?: AbortSignal } = {}): Promise<UserResponse> {
  return apiFetch<UserResponse>('/api/v1/users/me', { signal: options.signal })
}

/** 내 프로필 수정 (ROLE_USER). 보낸 항목만 바뀐다. 400 INVALID_INPUT, 409 DUPLICATE_PHONE_NUMBER */
export function updateMe(request: UpdateUserRequest): Promise<UserResponse> {
  return apiFetch<UserResponse>('/api/v1/users/me', { method: 'PATCH', body: request })
}
