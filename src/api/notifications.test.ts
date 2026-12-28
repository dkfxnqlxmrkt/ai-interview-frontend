import { afterEach, describe, expect, it, vi } from 'vitest'
import { API_BASE_URL } from '@/api/client'
import {
  NOTIFICATIONS_SUBSCRIBE_PATH,
  subscribeNotifications,
  type NotificationConnectionState,
  type NotificationEvent,
} from '@/api/notifications'
import { getAccessToken, setTokens } from '@/auth/token-store'
import { errorResponse, http, HttpResponse, mockSse, openSseStream, server, tokenResponse, url } from '@/test/server'

const FAST = { reconnectDelaysMs: [5] }

function subscribe() {
  const events: NotificationEvent[] = []
  const connected: boolean[] = []
  const states: NotificationConnectionState[] = []
  const stop = subscribeNotifications(
    {
      onEvent: (e) => events.push(e),
      onConnected: ({ reconnected }) => connected.push(reconnected),
      onStateChange: (s) => states.push(s),
    },
    FAST,
  )
  stops.push(stop)
  return { events, connected, states, stop }
}

const stops: (() => void)[] = []
afterEach(() => {
  stops.splice(0).forEach((stop) => stop())
})

function signIn(n = 1) {
  setTokens(tokenResponse(n))
}

describe('subscribeNotifications (SSE 알림 구독)', () => {
  it('Authorization 헤더로 연결하고 CONNECTED·REPORT_READY·REPORT_FAILED를 전달한다', async () => {
    signIn(1)
    const sse = mockSse()
    const { events, connected, states } = subscribe()

    await vi.waitFor(() => expect(connected).toEqual([false]))
    expect(sse.authorizations).toEqual(['Bearer access-1'])
    expect(states).toEqual(['connecting', 'open'])

    sse.latest().send('REPORT_READY', { sessionId: 42, reportId: 305, totalScore: 87.5 }, 'evt-1')
    sse.latest().send('REPORT_FAILED', { sessionId: 43 }, 'evt-2')
    await vi.waitFor(() => expect(events).toHaveLength(2))
    expect(events).toEqual([
      { type: 'REPORT_READY', id: 'evt-1', data: { sessionId: 42, reportId: 305, totalScore: 87.5 } },
      { type: 'REPORT_FAILED', id: 'evt-2', data: { sessionId: 43 } },
    ])
  })

  it('형식이 맞지 않는 데이터와 모르는 이벤트는 무시한다', async () => {
    signIn(1)
    const sse = mockSse()
    const { events, connected } = subscribe()
    await vi.waitFor(() => expect(connected).toHaveLength(1))

    // 계약 위반 data를 일부러 보낸다 (클라이언트가 무시하는지 확인)
    sse.latest().sendUnchecked('REPORT_READY', { sessionId: '42' })
    sse.latest().sendUnchecked('REPORT_READY', { sessionId: 42 })
    sse.latest().send('SOMETHING_ELSE', { sessionId: 42 })
    sse.latest().send('REPORT_FAILED', { sessionId: 7 })
    await vi.waitFor(() => expect(events).toHaveLength(1))
    expect(events[0]).toEqual({ type: 'REPORT_FAILED', id: null, data: { sessionId: 7 } })
  })

  it('401이면 토큰을 갱신하고 새 토큰으로 다시 연결한다', async () => {
    signIn(1)
    let refreshCalls = 0
    server.use(
      http.post(url('/api/v1/auth/refresh'), () => {
        refreshCalls++
        return HttpResponse.json(tokenResponse(2))
      }),
    )
    const sse = mockSse((attempt) => (attempt === 1 ? errorResponse(401, 'INVALID_TOKEN') : undefined))
    const { connected } = subscribe()

    await vi.waitFor(() => expect(connected).toEqual([false]))
    expect(refreshCalls).toBe(1)
    expect(sse.authorizations).toEqual(['Bearer access-1', 'Bearer access-2'])
    expect(getAccessToken()).toBe('access-2')
  })

  it('갱신한 토큰으로도 401이면 세션을 끝내고 더 연결하지 않는다', async () => {
    signIn(1)
    server.use(http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(tokenResponse(2))))
    const sse = mockSse(() => errorResponse(401, 'INVALID_TOKEN'))
    subscribe()

    await vi.waitFor(() => expect(getAccessToken()).toBeNull())
    await new Promise((r) => setTimeout(r, 30))
    expect(sse.authorizations).toEqual(['Bearer access-1', 'Bearer access-2'])
  })

  it('갱신이 거부되면(Refresh Token 만료) 더 연결하지 않는다', async () => {
    signIn(1)
    server.use(http.post(url('/api/v1/auth/refresh'), () => errorResponse(401, 'INVALID_TOKEN')))
    const sse = mockSse(() => errorResponse(401, 'INVALID_TOKEN'))
    subscribe()

    await vi.waitFor(() => expect(getAccessToken()).toBeNull())
    await new Promise((r) => setTimeout(r, 30))
    expect(sse.authorizations).toHaveLength(1)
  })

  it('연결 직후 바로 닫히면 쉬지 않고 붙지 않고 실패로 세어 간격을 둔다', async () => {
    signIn(1)
    const sse = mockSse()
    const stop = subscribeNotifications({ onEvent: () => undefined }, { reconnectDelaysMs: [200] })
    stops.push(stop)
    await vi.waitFor(() => expect(sse.connections).toHaveLength(1))

    sse.latest().close()
    await new Promise((r) => setTimeout(r, 80))
    expect(sse.connections).toHaveLength(1)
    await vi.waitFor(() => expect(sse.connections).toHaveLength(2))
  })

  it('401을 기다리는 사이 다른 요청이 이미 갱신했으면 다시 갱신하지 않고 새 토큰으로 연결한다', async () => {
    signIn(1)
    let refreshCalls = 0
    server.use(
      http.post(url('/api/v1/auth/refresh'), () => {
        refreshCalls++
        return HttpResponse.json(tokenResponse(9))
      }),
    )
    const sse = mockSse((attempt) => {
      if (attempt !== 1) return undefined
      setTokens(tokenResponse(2)) // 다른 요청이 갱신함
      return errorResponse(401, 'INVALID_TOKEN')
    })
    const { connected } = subscribe()

    await vi.waitFor(() => expect(connected).toEqual([false]))
    expect(sse.authorizations).toEqual(['Bearer access-1', 'Bearer access-2'])
    expect(refreshCalls).toBe(0)
  })

  it('서버가 연결을 닫으면 다시 연결하고 reconnected로 알린다 (놓친 이벤트 보완 신호)', async () => {
    signIn(1)
    const sse = mockSse()
    const { connected, states } = subscribe()
    await vi.waitFor(() => expect(connected).toEqual([false]))

    sse.latest().close()
    await vi.waitFor(() => expect(connected).toEqual([false, true]))
    expect(sse.connections).toHaveLength(2)
    expect(states).toContain('reconnecting')
    expect(states.at(-1)).toBe('open')
  })

  it('5xx·네트워크 오류는 간격을 두고 다시 연결하고, 처음 성공한 연결도 reconnected로 알린다', async () => {
    signIn(1)
    const sse = mockSse((attempt) => (attempt <= 2 ? errorResponse(503, 'INTERNAL_ERROR') : undefined))
    const { connected } = subscribe()

    await vi.waitFor(() => expect(connected).toEqual([true]))
    expect(sse.authorizations).toHaveLength(3)
  })

  it('Access Token이 메모리에 없으면 먼저 갱신하고 연결한다 (새로고침 직후)', async () => {
    server.use(http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(tokenResponse(3))))
    const sse = mockSse()
    const { connected } = subscribe()

    await vi.waitFor(() => expect(connected).toEqual([false]))
    expect(sse.authorizations).toEqual(['Bearer access-3'])
  })

  it('구독을 해제하면 연결을 닫고 다시 연결하지 않는다', async () => {
    signIn(1)
    const sse = mockSse()
    const { connected, stop } = subscribe()
    await vi.waitFor(() => expect(connected).toHaveLength(1))

    stop()
    await vi.waitFor(() => expect(sse.latest().closed).toBe(true))
    await new Promise((r) => setTimeout(r, 30))
    expect(sse.connections).toHaveLength(1)
  })
})

describe('구독 주소 (런타임 notificationBaseUrl)', () => {
  afterEach(() => {
    delete window.__APP_CONFIG__
    vi.resetModules()
  })

  it.each([
    ['있으면 알림 서비스 주소로', { notificationBaseUrl: 'http://localhost:8082' }, 'http://localhost:8082'],
    ['없으면 Core API 주소로', {}, API_BASE_URL],
  ])('%s 연결한다', async (_, config, expectedBase) => {
    const urls: string[] = []
    server.use(
      http.get(`*${NOTIFICATIONS_SUBSCRIBE_PATH}`, ({ request }) => {
        urls.push(request.url)
        return openSseStream(request).response
      }),
    )
    // 주소는 모듈을 읽을 때 정해지므로 설정을 넣고 다시 불러온다
    window.__APP_CONFIG__ = config
    vi.resetModules()
    const tokenStore = await import('@/auth/token-store')
    const notifications = await import('@/api/notifications')
    tokenStore.setTokens(tokenResponse(1))
    const onConnected = vi.fn()
    stops.push(notifications.subscribeNotifications({ onEvent: () => {}, onConnected }, FAST))

    await vi.waitFor(() => expect(onConnected).toHaveBeenCalled())
    expect(urls).toEqual([`${expectedBase}${NOTIFICATIONS_SUBSCRIBE_PATH}`])
  })
})
