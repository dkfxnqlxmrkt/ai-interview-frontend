// 알림 서비스의 SSE 알림 구독 (3-2 문서 2-3). 연결·재연결·401 토큰 갱신을 이 모듈 한 곳에서 한다.
// - 기본 EventSource는 Authorization 헤더를 못 보내므로 @microsoft/fetch-event-source를 쓴다. 토큰을 쿼리로 보내지 않는다.
// - 라이브러리 내부 재시도는 끄고(onerror에서 다시 던짐) 이 모듈의 루프가 재연결한다. 재연결마다 최신 토큰으로 헤더를 만든다.
// - Last-Event-ID 재전송이 없으므로, 연결될 때마다 onConnected로 알려 화면이 세션 상태를 다시 조회하게 한다.

import { fetchEventSource, type EventSourceMessage } from '@microsoft/fetch-event-source'
import { createTraceId, NOTIFICATION_BASE_URL, refreshSession, TRACE_ID_HEADER } from '@/api/client'
import { isApiError } from '@/api/errors'
import type { ReportFailedData, ReportReadyData } from '@/api/types'
import { clearTokens, getAccessToken } from '@/auth/token-store'

export const NOTIFICATIONS_SUBSCRIBE_PATH = '/api/v1/notifications/subscribe'

/** 실패가 이어질 때 재연결 간격(ms). 끝 값을 계속 쓴다 */
export const RECONNECT_DELAYS_MS: readonly number[] = [1_000, 2_000, 5_000, 10_000, 30_000]

/** 이보다 짧게 유지된 연결이 닫히면 실패로 보고 간격을 두고 재연결한다 */
export const MIN_STABLE_CONNECTION_MS = 5_000

/** 화면에 전달하는 알림 이벤트. id는 SSE id(원본 Kafka eventId 등) — 중복 표시 방지용 */
export type NotificationEvent =
  | { type: 'REPORT_READY'; id: string | null; data: ReportReadyData }
  | { type: 'REPORT_FAILED'; id: string | null; data: ReportFailedData }

/**
 * - connecting: 첫 연결 시도 중
 * - open: CONNECTED 수신, 이벤트를 받을 수 있음
 * - reconnecting: 끊겨서 다시 연결하는 중 (대기 포함)
 */
export type NotificationConnectionState = 'connecting' | 'open' | 'reconnecting'

export type NotificationHandlers = {
  onEvent: (event: NotificationEvent) => void
  /** CONNECTED 수신. reconnected는 이전 연결이 끊겼거나 실패한 뒤의 연결인지. 놓친 이벤트를 보완하려면 상태를 다시 조회한다 */
  onConnected?: (info: { reconnected: boolean }) => void
  onStateChange?: (state: NotificationConnectionState) => void
}

export type SubscribeOptions = {
  /** 테스트에서 재연결 간격을 줄일 때 쓴다 */
  reconnectDelaysMs?: readonly number[]
}

type AttemptResult =
  /** 서버가 스트림을 정상 종료 (30분 타임아웃 등) */
  | 'closed'
  /** 401: 토큰 갱신 후 재연결 */
  | 'unauthorized'
  /** 네트워크·5xx 등: 간격을 두고 재연결 */
  | 'error'
  /** 로그인 정보가 없거나 갱신이 거부됨: 구독 종료 */
  | 'auth-lost'
  | 'aborted'

class UnauthorizedError extends Error {}
class UnexpectedResponseError extends Error {}

/**
 * 알림 스트림을 구독한다. 반환 함수로 연결을 닫는다(로그아웃·언마운트).
 * 401이면 토큰을 한 번 갱신하고 바로 재연결한다. 갱신 직후에도 401이면 세션을 끝낸다(clearTokens('expired')).
 */
export function subscribeNotifications(handlers: NotificationHandlers, options: SubscribeOptions = {}): () => void {
  const delays = options.reconnectDelaysMs ?? RECONNECT_DELAYS_MS
  const controller = new AbortController()
  const { signal } = controller

  let connectedCount = 0
  /** 이어진 연결 실패 수. 연결에 성공한 시도가 끝나면 0으로 되돌린다 */
  let failures = 0
  /** 이번 시도에서 CONNECTED를 받았는지 */
  let connectedThisAttempt = false
  /** 이번 시도에서 CONNECTED를 받은 시각 */
  let connectedAt = 0
  /** 이번 시도에 쓴 Access Token. 401 뒤 다른 요청이 이미 갱신했으면 다시 갱신하지 않는다 */
  let tokenUsed: string | null = null

  function handleMessage(message: EventSourceMessage) {
    switch (message.event) {
      case 'CONNECTED': {
        connectedThisAttempt = true
        connectedAt = Date.now()
        const reconnected = connectedCount > 0 || failures > 0
        connectedCount++
        handlers.onStateChange?.('open')
        handlers.onConnected?.({ reconnected })
        return
      }
      case 'REPORT_READY':
      case 'REPORT_FAILED': {
        const data = parseData(message.data)
        if (data === null) return
        const id = message.id === '' ? null : message.id
        if (message.event === 'REPORT_READY') {
          if (typeof data.reportId !== 'number' || typeof data.totalScore !== 'number') return
          handlers.onEvent({
            type: 'REPORT_READY',
            id,
            data: { sessionId: data.sessionId, reportId: data.reportId, totalScore: data.totalScore },
          })
        } else {
          handlers.onEvent({ type: 'REPORT_FAILED', id, data: { sessionId: data.sessionId } })
        }
        return
      }
      default:
      // 모르는 이벤트는 무시한다 (하트비트는 주석 라인이라 여기로 오지 않는다)
    }
  }

  async function attempt(): Promise<AttemptResult> {
    connectedThisAttempt = false
    // 새로고침 직후처럼 Access Token이 메모리에 없으면 먼저 갱신한다 (apiFetch와 같은 규칙)
    if (getAccessToken() === null) {
      const refreshed = await refreshOrClassify()
      if (refreshed !== 'ok') return refreshed
    }
    const token = getAccessToken()
    if (token === null) return 'auth-lost'
    tokenUsed = token

    try {
      await fetchEventSource(`${NOTIFICATION_BASE_URL}${NOTIFICATIONS_SUBSCRIBE_PATH}`, {
        signal,
        // 백그라운드 탭에서도 연결을 유지해 알림을 받는다 (라이브러리 기본값은 숨김 탭에서 끊고 다시 연결)
        openWhenHidden: true,
        headers: { Authorization: `Bearer ${token}`, [TRACE_ID_HEADER]: createTraceId() },
        async onopen(response) {
          if (response.status === 401) throw new UnauthorizedError()
          const contentType = response.headers.get('content-type') ?? ''
          if (!response.ok || !contentType.startsWith('text/event-stream')) {
            throw new UnexpectedResponseError(`SSE 연결 실패: ${response.status}`)
          }
        },
        onmessage: handleMessage,
        onerror(error) {
          // 라이브러리 내부 재시도를 끈다. 재연결은 바깥 루프가 최신 토큰으로 한다
          throw error
        },
      })
    } catch (error) {
      if (signal.aborted) return 'aborted'
      if (error instanceof UnauthorizedError) return 'unauthorized'
      return 'error'
    }
    if (signal.aborted) return 'aborted'
    return 'closed'
  }

  /** 갱신 결과 분류: 거부(401·400, 토큰 삭제됨)면 auth-lost, 일시 장애면 error */
  async function refreshOrClassify(): Promise<'ok' | 'auth-lost' | 'error'> {
    try {
      await refreshSession()
      return 'ok'
    } catch (error) {
      if (signal.aborted) return 'error'
      if (isApiError(error) && (error.status === 401 || error.status === 400)) return 'auth-lost'
      return 'error'
    }
  }

  async function run() {
    /** 직전 401 뒤 갱신했는지. 갱신한 토큰으로도 401이면 세션을 끝낸다 */
    let refreshedAfter401 = false

    while (!signal.aborted) {
      handlers.onStateChange?.(connectedCount === 0 && failures === 0 ? 'connecting' : 'reconnecting')
      const result = await attempt()
      if (signal.aborted || result === 'aborted' || result === 'auth-lost') return

      if (connectedThisAttempt) {
        failures = 0
        refreshedAfter401 = false
      }

      if (result === 'unauthorized') {
        if (refreshedAfter401) {
          clearTokens('expired')
          return
        }
        refreshedAfter401 = true
        // 기다리는 사이 다른 요청이 이미 갱신했으면 새 토큰으로 바로 재연결한다 (불필요한 Rotation 방지)
        const current = getAccessToken()
        if (current !== null && current !== tokenUsed) continue
        const refreshed = await refreshOrClassify()
        if (refreshed === 'auth-lost') return
        if (refreshed === 'ok') continue // 새 토큰으로 바로 재연결
        refreshedAfter401 = false
      }

      // 연결 실패로 끝났으면 401 재갱신 허용을 되돌린다 (장애가 길어 새 토큰도 만료된 뒤의 401은 다시 갱신)
      if (result === 'error') refreshedAfter401 = false

      // 오래 유지되던 연결을 서버가 정상 종료(30분 타임아웃)했으면 바로 재연결, 그 외에는 간격을 둔다.
      // 연결 직후 바로 닫히면(프록시 등) 쉬지 않고 재연결하지 않도록 실패로 센다
      if (result === 'closed' && connectedThisAttempt && Date.now() - connectedAt >= MIN_STABLE_CONNECTION_MS) continue
      failures++
      const delay = delays[Math.min(failures - 1, delays.length - 1)] ?? 0
      handlers.onStateChange?.('reconnecting')
      await sleep(delay, signal)
    }
  }

  void run()
  return () => controller.abort()
}

function parseData(raw: string): ({ sessionId: number } & Record<string, unknown>) | null {
  try {
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed !== 'object' || parsed === null) return null
    const data = parsed as Record<string, unknown>
    if (typeof data.sessionId !== 'number') return null
    return data as { sessionId: number } & Record<string, unknown>
  } catch {
    return null
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve()
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, { once: true })
    function done() {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
  })
}
