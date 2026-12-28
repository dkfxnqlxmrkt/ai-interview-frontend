// Core API HTTP 클라이언트. 토큰 주입·401 갱신·X-Trace-Id·에러 변환을 이 모듈 한 곳에서 한다.
// 409/503/504는 자동 재시도하지 않고 ApiError로 넘긴다.

import { ApiError, clientErrorMessage, isApiError, isErrorResponse } from '@/api/errors'
import type { TokenResponse } from '@/api/types'
import { clearTokens, getAccessToken, getTokenGeneration, setTokens } from '@/auth/token-store'
import {
  readRuntimeConfig,
  resolveApiBaseUrl,
  resolveNotificationBaseUrl,
  resolveOAuth2BaseUrl,
} from '@/lib/runtime-config'

/** 런타임 config.js → 빌드 시점 VITE_API_BASE_URL → http://localhost:8080 (src/lib/runtime-config.ts) */
export const API_BASE_URL = resolveApiBaseUrl(readRuntimeConfig(), import.meta.env.VITE_API_BASE_URL)

/** Google 로그인 시작 주소: 런타임 oauth2BaseUrl → VITE_OAUTH2_BASE_URL → API_BASE_URL */
export const OAUTH2_BASE_URL = resolveOAuth2BaseUrl(
  readRuntimeConfig(),
  import.meta.env.VITE_OAUTH2_BASE_URL,
  API_BASE_URL,
)

/** 알림 서비스 주소: 런타임 notificationBaseUrl → API_BASE_URL */
export const NOTIFICATION_BASE_URL = resolveNotificationBaseUrl(readRuntimeConfig(), API_BASE_URL)

export const TRACE_ID_HEADER = 'X-Trace-Id'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type ApiRequestOptions = {
  method?: HttpMethod
  /** JSON으로 직렬화해 보낸다. undefined면 본문 없음 */
  body?: unknown
  /** Authorization 헤더를 붙이고 401이면 갱신을 시도한다. 기본 true */
  auth?: boolean
  signal?: AbortSignal
}

/** 경로를 Base URL과 합친다. 이미 절대 URL이면 그대로 쓴다. */
export function apiUrl(path: string): string {
  if (/^https?:\/\//.test(path)) return path
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`
}

/** 백엔드 검증 형식(^[A-Za-z0-9-]{1,64}$)에 맞는 16자리 hex */
export function createTraceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 16)
  }
  let id = ''
  for (let i = 0; i < 16; i++) id += Math.floor(Math.random() * 16).toString(16)
  return id
}

/**
 * Core API를 호출한다.
 * - 성공: 본문을 JSON으로 파싱해 돌려준다. 본문이 비어 있으면(202/204 등) undefined
 * - 실패: ApiError를 던진다 (서버 공통 에러 → 서버 code, 그 외 → NETWORK_ERROR/UNKNOWN_ERROR/ABORTED)
 * - auth 요청이 401이면 토큰을 한 번 갱신하고 원 요청을 한 번만 다시 보낸다.
 */
export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const auth = options.auth ?? true

  // 새로고침 직후처럼 Access Token이 메모리에 없으면 Refresh Token 쿠키로 먼저 갱신한다.
  if (auth && getAccessToken() === null) {
    await refreshSession()
  }

  const tokenUsed = getAccessToken()
  try {
    return await send<T>(path, options, auth)
  } catch (error) {
    if (!auth || !isApiError(error) || error.status !== 401) throw error
  }

  // 401: 갱신 1회 → 원 요청 1회 재시도. 갱신 실패면 refreshSession이 토큰을 지우고 에러를 던진다.
  // 응답을 기다리는 사이 다른 요청이 이미 갱신했다면 다시 갱신하지 않고 새 토큰으로 재시도한다.
  const current = getAccessToken()
  if (current === null || current === tokenUsed) await refreshSession()
  try {
    return await send<T>(path, options, auth)
  } catch (error) {
    // 방금 받은 토큰으로도 401이면 세션을 끝낸다 (다시 갱신하지 않음 — 무한 루프 방지)
    if (isApiError(error) && error.status === 401) clearTokens('expired')
    throw error
  }
}

async function send<T>(path: string, options: ApiRequestOptions, auth: boolean): Promise<T> {
  const traceId = createTraceId()
  const headers: Record<string, string> = {
    Accept: 'application/json',
    [TRACE_ID_HEADER]: traceId,
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (auth) {
    const token = getAccessToken()
    if (token !== null) headers.Authorization = `Bearer ${token}`
  }

  let response: Response
  try {
    response = await fetch(apiUrl(path), {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (error) {
    const aborted = options.signal?.aborted === true || (error instanceof DOMException && error.name === 'AbortError')
    const code = aborted ? 'ABORTED' : 'NETWORK_ERROR'
    throw new ApiError({ status: 0, code, message: clientErrorMessage(code), traceId, cause: error })
  }

  const responseTraceId = response.headers.get(TRACE_ID_HEADER) ?? traceId
  let text: string
  try {
    text = await response.text()
  } catch (error) {
    const aborted = options.signal?.aborted === true
    const code = aborted ? 'ABORTED' : 'NETWORK_ERROR'
    throw new ApiError({ status: response.status, code, message: clientErrorMessage(code), traceId, cause: error })
  }

  const body = parseJson(text)

  if (!response.ok) {
    if (isErrorResponse(body)) {
      throw new ApiError({
        status: body.status,
        code: body.code,
        message: body.message,
        traceId: body.traceId ?? responseTraceId,
        fieldErrors: body.fieldErrors,
        retryAfterSec: retryAfterSec(response.headers),
      })
    }
    throw new ApiError({
      status: response.status,
      code: 'UNKNOWN_ERROR',
      message: clientErrorMessage('UNKNOWN_ERROR'),
      traceId: responseTraceId,
    })
  }

  // 202(답변 제출)·204(로그아웃)처럼 본문이 없으면 undefined
  if (text === '') return undefined as T
  if (body === INVALID_JSON) {
    throw new ApiError({
      status: response.status,
      code: 'UNKNOWN_ERROR',
      message: clientErrorMessage('UNKNOWN_ERROR'),
      traceId: responseTraceId,
    })
  }
  return body as T
}

/** Retry-After 초 값. HTTP-date 형식이나 잘못된 값은 null */
function retryAfterSec(headers: Headers): number | null {
  const sec = Number(headers.get('Retry-After') ?? NaN)
  return Number.isFinite(sec) && sec > 0 ? Math.ceil(sec) : null
}

const INVALID_JSON = Symbol('invalid-json')

function parseJson(text: string): unknown {
  if (text === '') return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return INVALID_JSON
  }
}

// ---------------------------------------------------------------------------
// 토큰 갱신 (단일 비행)
// ---------------------------------------------------------------------------

const REFRESH_LOCK_NAME = 'ai-interview.token-refresh'

let refreshInFlight: Promise<TokenResponse> | null = null

/**
 * Refresh Token 쿠키로 토큰을 재발급하고 저장한다 (Rotation, 본문 없음). 새 Refresh Token은 응답 쿠키로 바뀐다.
 * 동시에 여러 곳에서 불러도 실제 요청은 한 번만 보내고 모두 같은 결과를 기다린다.
 * 같은 Refresh Token을 두 번 쓰면 서버가 탈취로 보고 전부 폐기하므로 반드시 이 함수로만 갱신한다.
 *
 * 실패:
 * - 쿠키 없음/거부(401·400): 토큰을 지우고(clearTokens('expired')) ApiError를 던진다
 * - 네트워크·5xx: 토큰을 유지하고 ApiError를 던진다 (일시 장애로 로그아웃시키지 않음)
 * - 응답을 기다리는 사이 로그아웃(clearTokens)되었으면: 새 토큰을 저장하지 않고 서버에 폐기를 요청한 뒤
 *   401 UNAUTHORIZED ApiError를 던진다
 */
export function refreshSession(): Promise<TokenResponse> {
  if (refreshInFlight === null) {
    refreshInFlight = withAuthLock(doRefresh).finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

/**
 * Refresh Token 쿠키를 바꾸는 요청(갱신·로그인·코드 교환·연결 확인·로그아웃)을 탭 사이에서 Web Locks API로 직렬화한다
 * (미지원이면 그냥 실행). 쿠키는 탭이 함께 쓰므로 잠금을 얻은 뒤의 요청에는 앞 요청이 바꾼 새 쿠키가 실린다.
 * 갱신과 로그아웃이 겹치면 서버가 재사용으로 보고 전부 폐기하고, 늦은 갱신 응답은 방금 로그인한 쿠키를 덮어쓴다.
 * 잠금 안의 작업에서 다시 잠금을 얻지 않는다(교착).
 */
export function withAuthLock<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && 'locks' in navigator && navigator.locks) {
    return navigator.locks.request(REFRESH_LOCK_NAME, task)
  }
  return task()
}

async function doRefresh(): Promise<TokenResponse> {
  // 요청 전 세대를 기억해 두고, 응답 뒤 바뀌었으면(그 사이 로그아웃) 새 토큰을 버린다
  const generation = getTokenGeneration()
  const tokenBefore = getAccessToken()

  let tokens: TokenResponse
  try {
    tokens = await send<TokenResponse>('/api/v1/auth/refresh', { method: 'POST' }, false)
  } catch (error) {
    // 기다리는 사이 로그인(Google 콜백의 코드 교환 등)으로 새 토큰을 받았으면 그 토큰은 지우지 않는다
    const loggedInMeanwhile = getAccessToken() !== tokenBefore
    if (isApiError(error) && (error.status === 401 || error.status === 400) && !loggedInMeanwhile) {
      clearTokens('expired')
    }
    throw error
  }
  if (getTokenGeneration() !== generation) {
    // 로그아웃이 옛 쿠키만 폐기했다면 방금 받은 새 쿠키도 서버에서 폐기한다 (실패 무시, 기다리지 않음)
    send<void>('/api/v1/auth/logout', { method: 'POST' }, false).catch(() => undefined)
    throw new ApiError({ status: 401, code: 'UNAUTHORIZED', message: '로그인이 필요합니다.' })
  }
  setTokens(tokens)
  return tokens
}
