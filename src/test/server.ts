// MSW 서버와 계약 형식 응답 헬퍼. 모든 테스트가 공유한다 (src/test/setup.ts에서 시작·초기화).
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { API_BASE_URL } from '@/api/client'
import { NOTIFICATIONS_SUBSCRIBE_PATH } from '@/api/notifications'
import { sseDataViolation } from '@/test/contracts'
import type {
  CreateSessionResponse,
  ErrorCode,
  FieldError,
  ReportResponse,
  SessionDetailResponse,
  TokenResponse,
  UserResponse,
} from '@/api/types'

export const url = (path: string) => `${API_BASE_URL}${path}`

// ---------------------------------------------------------------------------
// SSE (GET /api/v1/notifications/subscribe)
// ---------------------------------------------------------------------------

const encoder = new TextEncoder()

/** 열린 SSE 연결 하나. 테스트가 이벤트를 보내거나 서버 쪽에서 닫는다 */
export type SseConnection = {
  /** 요청의 Authorization 헤더 */
  authorization: string | null
  /** data가 계약(rest/notifications/sse-*.data)에 맞지 않으면 예외를 던진다 */
  send: (event: string, data: unknown, id?: string) => void
  /** 계약 검사 없이 보낸다. 형식이 틀린 data를 클라이언트가 견디는지 볼 때만 쓴다 */
  sendUnchecked: (event: string, data: unknown, id?: string) => void
  /** 서버가 스트림을 정상 종료한다 (30분 타임아웃 등) */
  close: () => void
  readonly closed: boolean
}

/** CONNECTED를 보내고 열린 채로 두는 text/event-stream 응답을 만든다. 요청이 취소되면 닫는다 */
export function openSseStream(request: Request): { connection: SseConnection; response: Response } {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  let closed = false
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c
    },
    cancel() {
      closed = true
    },
  })
  const connection: SseConnection = {
    authorization: request.headers.get('Authorization'),
    send(event, data, id) {
      const violation = sseDataViolation(event, data)
      if (violation) throw new Error(violation)
      connection.sendUnchecked(event, data, id)
    },
    sendUnchecked(event, data, id) {
      if (closed) return
      const idLine = id === undefined ? '' : `id:${id}\n`
      controller.enqueue(encoder.encode(`${idLine}event:${event}\ndata:${JSON.stringify(data)}\n\n`))
    },
    close() {
      if (closed) return
      closed = true
      try {
        controller.close()
      } catch {
        // 이미 취소된 스트림
      }
    },
    get closed() {
      return closed
    },
  }
  request.signal.addEventListener('abort', () => connection.close())
  connection.send('CONNECTED', {})
  return { connection, response: new HttpResponse(stream, { headers: { 'Content-Type': 'text/event-stream' } }) }
}

/** 기본 SSE 핸들러: 로그인한 화면 테스트가 모두 알림 구독을 열기 때문에 기본으로 둔다 */
const defaultSseHandler = http.get(url(NOTIFICATIONS_SUBSCRIBE_PATH), ({ request }) => openSseStream(request).response)

// 앱은 시작할 때 Refresh Token 쿠키로 /refresh를 한 번 시도한다. 기본은 쿠키 없음(401 INVALID_TOKEN) = 로그아웃 상태
const defaultRefreshHandler = http.post(url('/api/v1/auth/refresh'), () =>
  HttpResponse.json(errorBody(401, 'INVALID_TOKEN', '유효하지 않은 토큰입니다.'), { status: 401 }),
)

export const server = setupServer(defaultSseHandler, defaultRefreshHandler)

/**
 * SSE 연결을 기록하는 핸들러로 바꾼다.
 * respond가 Response를 돌려주면 그 응답(401 등)을 쓰고, undefined면 스트림을 연다. attempt는 1부터.
 */
export function mockSse(respond?: (attempt: number, request: Request) => Response | undefined) {
  const connections: SseConnection[] = []
  const authorizations: (string | null)[] = []
  server.use(
    http.get(url(NOTIFICATIONS_SUBSCRIBE_PATH), ({ request }) => {
      authorizations.push(request.headers.get('Authorization'))
      const custom = respond?.(authorizations.length, request)
      if (custom) return custom
      const { connection, response } = openSseStream(request)
      connections.push(connection)
      return response
    }),
  )
  return {
    connections,
    /** 시도마다 보낸 Authorization 헤더 */
    authorizations,
    latest: () => {
      const last = connections.at(-1)
      if (!last) throw new Error('열린 SSE 연결이 없다')
      return last
    },
  }
}

export function tokenResponse(n = 1): TokenResponse {
  return { accessToken: `access-${n}`, tokenType: 'Bearer', expiresIn: 1800 }
}

export const meResponse: UserResponse = {
  userId: 1,
  name: '홍길동',
  email: 'user@example.com',
  phoneNumber: '010-1234-5678',
  birthDate: '1998-03-15',
  gender: 'M',
  role: 'ROLE_USER',
  createdAt: '2026-12-01T09:00:00',
  oauthConnections: [],
  hasPassword: true,
}

export const sessionResponse: CreateSessionResponse = {
  sessionId: 42,
  status: 'IN_PROGRESS',
  occupation: 'ICT',
  experience: 'NEW',
  maxQuestions: 5,
  question: { qaLogId: 100, step: 1, questionType: 'MAIN', questionText: '자기소개를 해주세요.' },
}

/** 공통 에러 응답(3-2 1-3) 본문 */
export function errorBody(status: number, code: ErrorCode, message: string, fieldErrors?: FieldError[]) {
  return {
    timestamp: '2026-12-11T09:00:00+09:00',
    status,
    code,
    message,
    path: '/api/v1/test',
    traceId: 'trace-from-server',
    ...(fieldErrors ? { fieldErrors } : {}),
  }
}

export function errorResponse(status: number, code: ErrorCode, message = '에러 메시지', fieldErrors?: FieldError[]) {
  return HttpResponse.json(errorBody(status, code, message, fieldErrors), { status })
}

export { http, HttpResponse }

/** 새로고침 직후 로그인 복구 상태를 만든다: Refresh Token 쿠키가 있는 것처럼 refresh·me 응답. 관리자는 role을 넘긴다 */
export function signInAsUser(role: UserResponse['role'] = 'ROLE_USER') {
  server.use(
    http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(tokenResponse(1))),
    http.get(url('/api/v1/users/me'), () => HttpResponse.json({ ...meResponse, role })),
  )
}

/** 세션 상세 응답 (GET /api/v1/interviews/sessions/{id}) */
export function sessionDetail(overrides: Partial<SessionDetailResponse> = {}): SessionDetailResponse {
  return {
    sessionId: 42,
    occupation: 'ICT',
    experience: 'NEW',
    status: 'ANALYZING',
    maxQuestions: 5,
    answerRemainingSec: null,
    createdAt: '2026-12-11T10:00:00',
    finishedAt: '2026-12-11T10:12:00',
    completedAt: null,
    qaLogs: [],
    ...overrides,
  }
}

/** 종합 리포트 응답 (GET /api/v1/interviews/sessions/{id}/report) */
export function reportResponse(overrides: Partial<ReportResponse> = {}): ReportResponse {
  return {
    reportId: 305,
    sessionId: 42,
    totalScore: 87.5,
    categoryScores: { expertise: 90, logic: 85, communication: 88, attitude: 87 },
    overallFeedback: '전반적으로 논리적인 답변이었습니다.',
    strengths: ['경험을 구체적인 수치로 설명했습니다.'],
    weaknesses: ['결론을 먼저 말하면 더 좋습니다.'],
    createdAt: '2026-12-11T10:13:00',
    items: [
      {
        step: 1,
        questionType: 'MAIN',
        questionText: '자기소개를 해주세요.',
        answerText: '백엔드 개발자 홍길동입니다.',
        analysisStatus: 'COMPLETED',
        score: 88,
        aiFeedback: '핵심 경험을 잘 짚었습니다.',
        idealAnswerSummary: '지원 동기와 핵심 역량을 연결해 말한다.',
      },
      {
        step: 2,
        questionType: 'FOLLOW_UP',
        questionText: '그때 병목은 무엇이었나요?',
        answerText: '',
        analysisStatus: 'COMPLETED',
        score: 70.25,
        aiFeedback: '원인 분석이 부족합니다.',
        idealAnswerSummary: null,
      },
      {
        step: 3,
        questionType: 'MAIN',
        questionText: '협업 경험을 말해 주세요.',
        answerText: null,
        analysisStatus: 'SKIPPED',
        score: null,
        aiFeedback: null,
        idealAnswerSummary: null,
      },
    ],
    ...overrides,
  }
}
