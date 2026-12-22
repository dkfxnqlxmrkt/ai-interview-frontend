import type { ErrorCode, ErrorResponse, FieldError } from '@/api/types'

/** 서버 응답이 아닌, 클라이언트에서 판단한 에러 코드 */
export type ClientErrorCode =
  /** 요청이 서버에 닿지 못함 (오프라인, CORS, DNS 등) */
  | 'NETWORK_ERROR'
  /** 응답 본문이 공통 에러 형식이 아님 (프록시 502 HTML 등) */
  | 'UNKNOWN_ERROR'
  /** AbortSignal로 요청을 취소함 */
  | 'ABORTED'

export type ApiErrorCode = ErrorCode | ClientErrorCode

const CLIENT_ERROR_CODES: readonly ClientErrorCode[] = ['NETWORK_ERROR', 'UNKNOWN_ERROR', 'ABORTED']

type ApiErrorInit = {
  /** HTTP 상태. 응답이 없으면 0 */
  status: number
  code: ApiErrorCode
  message: string
  traceId?: string | null
  fieldErrors?: FieldError[]
  retryAfterSec?: number | null
  cause?: unknown
}

/** API 호출 실패. 화면은 code로 분기한다. */
export class ApiError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  readonly traceId: string | null
  /** INVALID_INPUT일 때 필드별 메시지. 그 외에는 빈 배열 */
  readonly fieldErrors: FieldError[]
  /** 응답 헤더 Retry-After(초). 없거나 초 단위가 아니면 null (429 EMAIL_VERIFICATION_TOO_FREQUENT, 3-2 문서 1-6) */
  readonly retryAfterSec: number | null

  constructor(init: ApiErrorInit) {
    super(init.message, init.cause === undefined ? undefined : { cause: init.cause })
    this.name = 'ApiError'
    this.status = init.status
    this.code = init.code
    this.traceId = init.traceId ?? null
    this.fieldErrors = init.fieldErrors ?? []
    this.retryAfterSec = init.retryAfterSec ?? null
  }

  /** 서버 공통 에러 응답에서 만든 에러인지 (클라이언트 코드가 아님) */
  get isServerError(): boolean {
    return !isClientErrorCode(this.code)
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

export function isClientErrorCode(code: string): code is ClientErrorCode {
  return (CLIENT_ERROR_CODES as readonly string[]).includes(code)
}

/** error가 ApiError이고 code가 codes 중 하나인지 */
export function hasErrorCode(error: unknown, ...codes: ApiErrorCode[]): error is ApiError {
  return isApiError(error) && codes.includes(error.code)
}

export function isAbortError(error: unknown): boolean {
  return hasErrorCode(error, 'ABORTED')
}

/** 응답 본문이 공통 에러 형식인지 검사한다 */
export function isErrorResponse(body: unknown): body is ErrorResponse {
  if (typeof body !== 'object' || body === null) return false
  const b = body as Record<string, unknown>
  return typeof b.status === 'number' && typeof b.code === 'string' && typeof b.message === 'string'
}

/**
 * 화면이 보여줄 복구 안내 종류.
 * - retry: 잠시 후 같은 요청을 다시 보내도 됨 (자동 재시도하지 않고 버튼으로 안내)
 * - resync-session: 세션 상태를 다시 조회한 뒤 안내 (INVALID_SESSION_STATUS)
 * - relogin: 다시 로그인 필요
 * - fix-input: 입력값을 고쳐야 함 (fieldErrors 또는 중복 필드)
 * - none: 위에 해당 없음. code별로 화면이 처리
 */
export type ErrorRecovery = 'retry' | 'resync-session' | 'relogin' | 'fix-input' | 'none'

export function recoveryOf(error: unknown): ErrorRecovery {
  if (!isApiError(error)) return 'none'
  switch (error.code) {
    case 'NETWORK_ERROR':
    case 'INTERNAL_ERROR':
    case 'AI_WORKER_UNAVAILABLE':
    case 'AI_WORKER_TIMEOUT':
      return 'retry'
    case 'INVALID_SESSION_STATUS':
      return 'resync-session'
    case 'UNAUTHORIZED':
    case 'INVALID_TOKEN':
    case 'INVALID_AUTHORIZATION_CODE':
      return 'relogin'
    case 'INVALID_INPUT':
    case 'DUPLICATE_LOGIN_ID':
    case 'DUPLICATE_EMAIL':
    case 'DUPLICATE_PHONE_NUMBER':
      return 'fix-input'
    case 'UNKNOWN_ERROR':
      // 프록시·게이트웨이 5xx 등 공통 형식이 아닌 서버 오류는 재시도 안내
      return error.status >= 500 || error.status === 429 ? 'retry' : 'none'
    default:
      return 'none'
  }
}

/** 재시도 안내(버튼)를 보여줘야 하는지. 500/503/504/네트워크 오류 등 */
export function isRetryable(error: unknown): boolean {
  return recoveryOf(error) === 'retry'
}

const CLIENT_MESSAGES: Record<ClientErrorCode, string> = {
  NETWORK_ERROR: '서버에 연결할 수 없습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.',
  UNKNOWN_ERROR: '알 수 없는 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
  ABORTED: '요청이 취소되었습니다.',
}

export function clientErrorMessage(code: ClientErrorCode): string {
  return CLIENT_MESSAGES[code]
}

/** 화면에 보여줄 문구. ApiError가 아니면 일반 문구 */
export function errorMessage(error: unknown): string {
  if (isApiError(error)) return error.message
  return CLIENT_MESSAGES.UNKNOWN_ERROR
}
