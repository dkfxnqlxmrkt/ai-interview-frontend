import { apiFetch } from '@/api/client'
import type { UserResponse } from '@/api/types'

/** 내 프로필 조회 (ROLE_USER) */
export function getMe(options: { signal?: AbortSignal } = {}): Promise<UserResponse> {
  return apiFetch<UserResponse>('/api/v1/users/me', { signal: options.signal })
}
