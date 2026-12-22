import { beforeEach, describe, expect, it } from 'vitest'
import { logout } from '@/api/auth'
import { apiFetch, createTraceId, refreshSession } from '@/api/client'
import { ApiError, isApiError } from '@/api/errors'
import { getAccessToken, getRefreshToken, REFRESH_TOKEN_KEY, setTokens } from '@/auth/token-store'
import {
  errorBody,
  errorResponse,
  http,
  HttpResponse,
  meResponse,
  server,
  sessionResponse,
  tokenResponse,
  url,
} from '@/test/server'

function login(n = 1) {
  setTokens(tokenResponse(n))
}

async function catchError(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise
  } catch (e) {
    if (isApiError(e)) return e
    throw e
  }
  throw new Error('에러가 발생해야 한다')
}

describe('apiFetch 요청 헤더', () => {
  beforeEach(() => login())

  it('Authorization Bearer와 16자리 hex X-Trace-Id를 붙인다', async () => {
    let headers: Headers | undefined
    server.use(
      http.get(url('/api/v1/users/me'), ({ request }) => {
        headers = request.headers
        return HttpResponse.json(meResponse)
      }),
    )
    await apiFetch('/api/v1/users/me')
    expect(headers?.get('Authorization')).toBe('Bearer access-1')
    expect(headers?.get('X-Trace-Id')).toMatch(/^[0-9a-f]{16}$/)
  })

  it('요청마다 다른 X-Trace-Id를 쓴다', async () => {
    const ids: string[] = []
    server.use(
      http.get(url('/api/v1/x'), ({ request }) => {
        ids.push(request.headers.get('X-Trace-Id') ?? '')
        return HttpResponse.json({})
      }),
    )
    await apiFetch('/api/v1/x')
    await apiFetch('/api/v1/x')
    expect(ids[0]).not.toBe(ids[1])
  })

  it('createTraceId는 백엔드 검증 형식에 맞는다', () => {
    expect(createTraceId()).toMatch(/^[0-9a-f]{16}$/)
  })

  it('auth: false이면 Authorization을 붙이지 않는다', async () => {
    let auth: string | null = 'x'
    server.use(
      http.post(url('/api/v1/auth/login'), ({ request }) => {
        auth = request.headers.get('Authorization')
        return HttpResponse.json(tokenResponse(1))
      }),
    )
    await apiFetch('/api/v1/auth/login', { method: 'POST', body: {}, auth: false })
    expect(auth).toBeNull()
  })

  it('body를 JSON으로 보낸다', async () => {
    let body: unknown
    let contentType: string | null = null
    server.use(
      http.post(url('/api/v1/interviews/sessions'), async ({ request }) => {
        contentType = request.headers.get('Content-Type')
        body = await request.json()
        return HttpResponse.json(sessionResponse, { status: 201 })
      }),
    )
    await apiFetch('/api/v1/interviews/sessions', { method: 'POST', body: { occupation: 'ICT', experience: 'NEW' } })
    expect(body).toEqual({ occupation: 'ICT', experience: 'NEW' })
    expect(contentType).toBe('application/json')
  })
})

describe('apiFetch 응답·에러 변환', () => {
  beforeEach(() => login())

  it('202 빈 본문은 undefined를 돌려준다', async () => {
    server.use(http.post(url('/api/v1/a'), () => new HttpResponse(null, { status: 202 })))
    await expect(apiFetch('/api/v1/a', { method: 'POST', body: {} })).resolves.toBeUndefined()
  })

  it('204 빈 본문은 undefined를 돌려준다', async () => {
    server.use(http.post(url('/api/v1/a'), () => new HttpResponse(null, { status: 204 })))
    await expect(apiFetch('/api/v1/a', { method: 'POST', body: {} })).resolves.toBeUndefined()
  })

  it('공통 에러 응답을 ApiError(code, traceId, fieldErrors)로 바꾼다', async () => {
    server.use(
      http.post(url('/api/v1/a'), () =>
        errorResponse(400, 'INVALID_INPUT', '입력값이 올바르지 않습니다.', [
          { field: 'loginId', message: '4자 이상이어야 합니다.' },
        ]),
      ),
    )
    const error = await catchError(apiFetch('/api/v1/a', { method: 'POST', body: {}, auth: false }))
    expect(error.status).toBe(400)
    expect(error.code).toBe('INVALID_INPUT')
    expect(error.message).toBe('입력값이 올바르지 않습니다.')
    expect(error.traceId).toBe('trace-from-server')
    expect(error.fieldErrors).toEqual([{ field: 'loginId', message: '4자 이상이어야 합니다.' }])
  })

  it.each([
    ['15', 15],
    ['0.2', 1],
    [null, null],
    ['Wed, 21 Oct 2026 07:28:00 GMT', null],
    ['0', null],
  ])('Retry-After %s 헤더를 retryAfterSec %s로 읽는다', async (header, expected) => {
    server.use(
      http.post(url('/api/v1/a'), () =>
        HttpResponse.json(errorBody(429, 'EMAIL_VERIFICATION_TOO_FREQUENT', '잠시 후 다시 요청해 주세요.'), {
          status: 429,
          headers: header === null ? {} : { 'Retry-After': header },
        }),
      ),
    )
    const error = await catchError(apiFetch('/api/v1/a', { method: 'POST', body: {}, auth: false }))
    expect(error.code).toBe('EMAIL_VERIFICATION_TOO_FREQUENT')
    expect(error.retryAfterSec).toBe(expected)
  })

  it('공통 형식이 아닌 5xx 응답은 UNKNOWN_ERROR가 된다', async () => {
    server.use(http.get(url('/api/v1/a'), () => new HttpResponse('<html>Bad Gateway</html>', { status: 502 })))
    const error = await catchError(apiFetch('/api/v1/a'))
    expect(error.code).toBe('UNKNOWN_ERROR')
    expect(error.status).toBe(502)
  })

  it('네트워크 오류는 NETWORK_ERROR가 된다', async () => {
    server.use(http.get(url('/api/v1/a'), () => HttpResponse.error()))
    const error = await catchError(apiFetch('/api/v1/a'))
    expect(error.code).toBe('NETWORK_ERROR')
    expect(error.status).toBe(0)
  })

  it('AbortSignal로 취소하면 ABORTED가 된다', async () => {
    server.use(http.get(url('/api/v1/a'), () => HttpResponse.json({})))
    const controller = new AbortController()
    controller.abort()
    const error = await catchError(apiFetch('/api/v1/a', { signal: controller.signal }))
    expect(error.code).toBe('ABORTED')
  })

  it.each([
    [409, 'INVALID_SESSION_STATUS'],
    [503, 'AI_WORKER_UNAVAILABLE'],
    [504, 'AI_WORKER_TIMEOUT'],
  ] as const)('%i는 자동 재시도하지 않고 요청은 한 번만 보낸다', async (status, code) => {
    let calls = 0
    server.use(
      http.post(url('/api/v1/a'), () => {
        calls++
        return errorResponse(status, code)
      }),
    )
    const error = await catchError(apiFetch('/api/v1/a', { method: 'POST', body: {} }))
    expect(error.code).toBe(code)
    expect(calls).toBe(1)
  })
})

describe('apiFetch 401 토큰 갱신', () => {
  it('401이면 갱신 1회 후 새 토큰으로 원 요청을 재시도한다', async () => {
    login(1)
    let refreshBody: unknown
    let refreshCalls = 0
    const seenAuth: Array<string | null> = []
    server.use(
      http.get(url('/api/v1/users/me'), ({ request }) => {
        const auth = request.headers.get('Authorization')
        seenAuth.push(auth)
        return auth === 'Bearer access-2' ? HttpResponse.json(meResponse) : errorResponse(401, 'INVALID_TOKEN')
      }),
      http.post(url('/api/v1/auth/refresh'), async ({ request }) => {
        refreshCalls++
        refreshBody = await request.json()
        return HttpResponse.json(tokenResponse(2))
      }),
    )
    await expect(apiFetch('/api/v1/users/me')).resolves.toEqual(meResponse)
    expect(refreshCalls).toBe(1)
    expect(refreshBody).toEqual({ refreshToken: 'refresh-1' })
    expect(seenAuth).toEqual(['Bearer access-1', 'Bearer access-2'])
  })

  it('갱신 후 새 Refresh Token으로 교체 저장한다 (Rotation)', async () => {
    login(1)
    server.use(
      http.get(url('/api/v1/users/me'), ({ request }) =>
        request.headers.get('Authorization') === 'Bearer access-2'
          ? HttpResponse.json(meResponse)
          : errorResponse(401, 'INVALID_TOKEN'),
      ),
      http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(tokenResponse(2))),
    )
    await apiFetch('/api/v1/users/me')
    expect(getAccessToken()).toBe('access-2')
    expect(getRefreshToken()).toBe('refresh-2')
    expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBe('refresh-2')
  })

  it('동시에 401이 여러 건이어도 갱신 요청은 한 번만 보낸다', async () => {
    login(1)
    let refreshCalls = 0
    server.use(
      http.get(url('/api/v1/:name'), ({ request }) =>
        request.headers.get('Authorization') === 'Bearer access-2'
          ? HttpResponse.json({ ok: true })
          : errorResponse(401, 'INVALID_TOKEN'),
      ),
      http.post(url('/api/v1/auth/refresh'), async () => {
        refreshCalls++
        await new Promise((r) => setTimeout(r, 30))
        return HttpResponse.json(tokenResponse(2))
      }),
    )
    const results = await Promise.all([apiFetch('/api/v1/a'), apiFetch('/api/v1/b'), apiFetch('/api/v1/c')])
    expect(results).toHaveLength(3)
    expect(refreshCalls).toBe(1)
  })

  it('갱신이 401로 거부되면 토큰을 지우고 에러를 던진다', async () => {
    login(1)
    server.use(
      http.get(url('/api/v1/users/me'), () => errorResponse(401, 'INVALID_TOKEN')),
      http.post(url('/api/v1/auth/refresh'), () => errorResponse(401, 'INVALID_TOKEN')),
    )
    const error = await catchError(apiFetch('/api/v1/users/me'))
    expect(error.status).toBe(401)
    expect(getAccessToken()).toBeNull()
    expect(getRefreshToken()).toBeNull()
  })

  it('갱신 후 재시도도 401이면 다시 갱신하지 않고 토큰을 지운다 (무한 루프 없음)', async () => {
    login(1)
    let refreshCalls = 0
    let meCalls = 0
    server.use(
      http.get(url('/api/v1/users/me'), () => {
        meCalls++
        return errorResponse(401, 'INVALID_TOKEN')
      }),
      http.post(url('/api/v1/auth/refresh'), () => {
        refreshCalls++
        return HttpResponse.json(tokenResponse(2))
      }),
    )
    const error = await catchError(apiFetch('/api/v1/users/me'))
    expect(error.status).toBe(401)
    expect(refreshCalls).toBe(1)
    expect(meCalls).toBe(2)
    expect(getRefreshToken()).toBeNull()
  })

  it('갱신이 네트워크 오류로 실패하면 토큰을 유지한다', async () => {
    login(1)
    server.use(
      http.get(url('/api/v1/users/me'), () => errorResponse(401, 'INVALID_TOKEN')),
      http.post(url('/api/v1/auth/refresh'), () => HttpResponse.error()),
    )
    const error = await catchError(apiFetch('/api/v1/users/me'))
    expect(error.code).toBe('NETWORK_ERROR')
    expect(getRefreshToken()).toBe('refresh-1')
  })

  it('갱신이 5xx로 실패해도 토큰을 유지한다', async () => {
    login(1)
    server.use(
      http.get(url('/api/v1/users/me'), () => errorResponse(401, 'INVALID_TOKEN')),
      http.post(url('/api/v1/auth/refresh'), () => errorResponse(500, 'INTERNAL_ERROR')),
    )
    await catchError(apiFetch('/api/v1/users/me'))
    expect(getRefreshToken()).toBe('refresh-1')
  })

  it('Access Token이 없고 Refresh Token만 있으면 요청 전에 먼저 갱신한다', async () => {
    window.localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-1')
    const order: string[] = []
    server.use(
      http.post(url('/api/v1/auth/refresh'), () => {
        order.push('refresh')
        return HttpResponse.json(tokenResponse(2))
      }),
      http.get(url('/api/v1/users/me'), ({ request }) => {
        order.push(`me:${request.headers.get('Authorization')}`)
        return HttpResponse.json(meResponse)
      }),
    )
    await apiFetch('/api/v1/users/me')
    expect(order).toEqual(['refresh', 'me:Bearer access-2'])
  })

  it('auth: false 요청의 401은 갱신하지 않는다 (잘못된 비밀번호)', async () => {
    let refreshCalls = 0
    server.use(
      http.post(url('/api/v1/auth/login'), () => errorResponse(401, 'INVALID_CREDENTIALS')),
      http.post(url('/api/v1/auth/refresh'), () => {
        refreshCalls++
        return HttpResponse.json(tokenResponse(2))
      }),
    )
    const error = await catchError(apiFetch('/api/v1/auth/login', { method: 'POST', body: {}, auth: false }))
    expect(error.code).toBe('INVALID_CREDENTIALS')
    expect(refreshCalls).toBe(0)
  })

  it('refresh 진행 중 로그아웃하면 새 토큰을 저장하지 않고 서버에 폐기 요청한다', async () => {
    login(1)
    let releaseRefresh: () => void = () => undefined
    const refreshGate = new Promise<void>((r) => {
      releaseRefresh = r
    })
    let refreshStarted: () => void = () => undefined
    const started = new Promise<void>((r) => {
      refreshStarted = r
    })
    const revoked: unknown[] = []
    let revokedNew: () => void = () => undefined
    const newRevoked = new Promise<void>((r) => {
      revokedNew = r
    })
    server.use(
      http.post(url('/api/v1/auth/refresh'), async () => {
        refreshStarted()
        await refreshGate
        return HttpResponse.json(tokenResponse(2))
      }),
      http.post(url('/api/v1/auth/logout'), async ({ request }) => {
        const body = (await request.json()) as { refreshToken: string }
        revoked.push(body)
        if (body.refreshToken === 'refresh-2') revokedNew()
        return new HttpResponse(null, { status: 204 })
      }),
    )

    const refreshing = catchError(refreshSession())
    await started
    await logout()
    releaseRefresh()

    const error = await refreshing
    expect(error.code).toBe('UNAUTHORIZED')
    expect(getAccessToken()).toBeNull()
    expect(getRefreshToken()).toBeNull()
    expect(window.localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull()
    // 옛 토큰은 logout()이, 새 토큰은 갱신 경로가 폐기한다
    await newRevoked
    expect(revoked).toEqual([{ refreshToken: 'refresh-1' }, { refreshToken: 'refresh-2' }])
  })
})
