// backend 계약(JSON Schema) 소비자 테스트 (AIS-31).
// 1) 계약 폴더가 있다(없으면 실패) 2) 목 fixture가 스키마에 맞다 3) 계약 예시를 API 레이어·화면이 그대로 처리한다
// 4) 필수 필드 누락·타입 변경 등은 실패한다(음성 확인).
// 각 테스트의 HttpResponse.json(...) 목 응답과 SSE 목 data는 src/test/setup.ts·server.ts의 가드가 모든 테스트에서 검사한다.
import { render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  completePasswordReset,
  confirmEmailVerification,
  confirmLoginIdRecovery,
  confirmPasswordReset,
  exchangeOAuthCode,
  linkOAuthAccount,
  login,
  refresh,
  requestEmailVerification,
  requestLoginIdRecovery,
  requestPasswordReset,
  withdraw,
  signup,
} from '@/api/auth'
import { apiFetch } from '@/api/client'
import { isApiError } from '@/api/errors'
import { createSession, finishSession, getReport, getSession, getSessions, requestNextQuestion } from '@/api/interviews'
import { subscribeNotifications, type NotificationEvent } from '@/api/notifications'
import type {
  CreateSessionResponse,
  ErrorCode,
  ErrorResponse,
  FinishSessionResponse,
  LoginIdRecoveryResponse,
  PageResponse,
  QuestionResponse,
  ReportResponse,
  SessionDetailResponse,
  SessionSummaryResponse,
  SignupResponse,
  TokenResponse,
  UserResponse,
} from '@/api/types'
import { changePassword, getMe, updateMe } from '@/api/users'
import { setTokens } from '@/auth/token-store'
import { routes } from '@/routes'
import {
  assertContractsDir,
  CONTRACTS_DIR,
  contractViolation,
  mockedResponseViolation,
  restExample,
  restExamples,
  restSchema,
  restSchemaFiles,
  sseDataViolation,
} from '@/test/contracts'
import {
  errorBody,
  http,
  HttpResponse,
  meResponse,
  mockSse,
  openSseStream,
  reportResponse,
  server,
  sessionDetail,
  sessionResponse,
  signInAsUser,
  tokenResponse,
  url,
} from '@/test/server'

const SESSIONS = '/api/v1/interviews/sessions'

/** frontend가 검증하는 스키마 (backend 계약 README 표의 rest/**). 계약에 스키마가 늘면 매핑(contracts.ts)을 함께 고친다 */
const EXPECTED_SCHEMAS = [
  'auth/login-id-recovery.response.schema.json',
  'auth/signup.response.schema.json',
  'auth/token.response.schema.json',
  'common/error.response.schema.json',
  'interviews/create-session.response.schema.json',
  'interviews/finish.response.schema.json',
  'interviews/get-report.response.schema.json',
  'interviews/get-session.response.schema.json',
  'interviews/list-sessions.response.schema.json',
  'interviews/next-question.response.schema.json',
  'notifications/sse-connected.data.schema.json',
  'notifications/sse-report-failed.data.schema.json',
  'notifications/sse-report-ready.data.schema.json',
  'users/me.response.schema.json',
]

/** ErrorCode 타입의 모든 값. 타입에 코드를 더하거나 빼면 이 목록도 고쳐야 컴파일된다 */
const ERROR_CODES = {
  INVALID_INPUT: true,
  UNAUTHORIZED: true,
  INVALID_TOKEN: true,
  INVALID_CREDENTIALS: true,
  INVALID_AUTHORIZATION_CODE: true,
  INVALID_VERIFICATION_CODE: true,
  VERIFICATION_CODE_EXPIRED: true,
  VERIFICATION_ATTEMPTS_EXCEEDED: true,
  EMAIL_VERIFICATION_TOO_FREQUENT: true,
  EMAIL_NOT_VERIFIED: true,
  EMAIL_SEND_FAILED: true,
  INVALID_OAUTH2_LINK_TOKEN: true,
  INVALID_CURRENT_PASSWORD: true,
  PASSWORD_NOT_SET: true,
  EMAIL_MISMATCH: true,
  FORBIDDEN: true,
  USER_NOT_FOUND: true,
  NOT_FOUND: true,
  SESSION_NOT_FOUND: true,
  QA_LOG_NOT_FOUND: true,
  METHOD_NOT_ALLOWED: true,
  DUPLICATE_LOGIN_ID: true,
  DUPLICATE_EMAIL: true,
  DUPLICATE_PHONE_NUMBER: true,
  OAUTH2_EMAIL_NOT_VERIFIED: true,
  UNSUPPORTED_OAUTH2_PROVIDER: true,
  INVALID_SESSION_STATUS: true,
  ANSWER_ALREADY_SUBMITTED: true,
  PREVIOUS_ANSWER_REQUIRED: true,
  QUESTION_LIMIT_REACHED: true,
  REPORT_NOT_READY: true,
  ACCOUNT_LOCKED: true,
  INTERNAL_ERROR: true,
  AI_WORKER_UNAVAILABLE: true,
  AI_WORKER_TIMEOUT: true,
} satisfies Record<ErrorCode, true>

const examples = restExamples()

describe('계약 폴더', () => {
  it(`backend 계약 rest/ 폴더를 읽는다 (${CONTRACTS_DIR})`, () => {
    expect(() => assertContractsDir()).not.toThrow()
    expect(examples.length).toBeGreaterThan(0)
  })

  it('폴더가 없으면 건너뛰지 않고 실패한다', () => {
    expect(() => assertContractsDir('/nonexistent/contracts/rest')).toThrow(/계약 폴더가 없다/)
  })

  it('frontend가 쓰는 스키마가 모두 있고, 모르는 스키마가 없다', () => {
    expect(restSchemaFiles().sort()).toEqual(EXPECTED_SCHEMAS)
  })

  it('ErrorCode 타입이 오류 응답 스키마의 code enum과 같다', () => {
    const schema = restSchema('common/error.response.schema.json').schema as {
      properties: { code: { enum: string[] } }
    }
    expect(Object.keys(ERROR_CODES).sort()).toEqual([...schema.properties.code.enum].sort())
  })

  it.each(examples.map((e) => [e.name, e] as const))('예시 %s는 자기 스키마에 맞는다', (_, example) => {
    expect(contractViolation(example.schema, example.data)).toBeNull()
  })
})

describe('목 fixture (src/test/server.ts)가 계약에 맞는다', () => {
  const fixtures: [string, string, unknown][] = [
    ['tokenResponse()', 'auth/token.response.schema.json', tokenResponse()],
    ['signup 201', 'auth/signup.response.schema.json', { userId: 7 }],
    ['meResponse', 'users/me.response.schema.json', meResponse],
    [
      'meResponse (소셜 연동)',
      'users/me.response.schema.json',
      { ...meResponse, oauthConnections: [{ provider: 'GOOGLE', connectedAt: '2026-12-02T10:00:00' }] },
    ],
    ['sessionResponse', 'interviews/create-session.response.schema.json', sessionResponse],
    ['sessionResponse.question', 'interviews/next-question.response.schema.json', sessionResponse.question],
    ['finish 202', 'interviews/finish.response.schema.json', { sessionId: 42, status: 'ANALYZING' }],
    ['sessionDetail()', 'interviews/get-session.response.schema.json', sessionDetail()],
    [
      'sessionDetail(qaLogs)',
      'interviews/get-session.response.schema.json',
      sessionDetail({
        status: 'IN_PROGRESS',
        finishedAt: null,
        qaLogs: [
          {
            ...sessionResponse.question,
            answerText: null,
            answerTimeSec: 0,
            analysisStatus: 'PENDING',
            score: null,
            aiFeedback: null,
          },
        ],
      }),
    ],
    ['reportResponse()', 'interviews/get-report.response.schema.json', reportResponse()],
    ['errorBody(401)', 'common/error.response.schema.json', errorBody(401, 'INVALID_TOKEN', '토큰 만료')],
    [
      'errorBody(400, fieldErrors)',
      'common/error.response.schema.json',
      errorBody(400, 'INVALID_INPUT', '입력값 오류', [{ field: 'loginId', message: '4자 이상' }]),
    ],
    ['SSE CONNECTED {}', 'notifications/sse-connected.data.schema.json', {}],
  ]

  it.each(fixtures)('%s', (_, schema, data) => {
    expect(contractViolation(schema, data)).toBeNull()
  })
})

describe('계약 예시를 API 레이어가 그대로 처리한다', () => {
  const signIn = () => setTokens(tokenResponse(1))

  it('auth/token.response: login·refresh·oauth2/token', async () => {
    const body = restExample<TokenResponse>('auth/token.response.json')
    server.use(
      http.post(url('/api/v1/auth/login'), () => HttpResponse.json(body)),
      http.post(url('/api/v1/auth/refresh'), () => HttpResponse.json(body)),
      http.post(url('/api/v1/auth/oauth2/token'), () => HttpResponse.json(body)),
    )
    await expect(login({ loginId: 'tester', password: 'password1!' })).resolves.toEqual(body)
    await expect(refresh()).resolves.toEqual(body)
    await expect(exchangeOAuthCode('code')).resolves.toEqual(body)
  })

  it('auth/token.response: oauth2/link', async () => {
    const body = restExample<TokenResponse>('auth/token.response.json')
    server.use(http.post(url('/api/v1/auth/oauth2/link'), () => HttpResponse.json(body)))
    await expect(linkOAuthAccount({ linkToken: 'link', password: 'password1!' })).resolves.toEqual(body)
  })

  it('email-verifications·confirm: 204 본문 없음', async () => {
    server.use(
      http.post(url('/api/v1/auth/email-verifications'), () => new HttpResponse(null, { status: 204 })),
      http.post(url('/api/v1/auth/email-verifications/confirm'), () => new HttpResponse(null, { status: 204 })),
    )
    await expect(requestEmailVerification({ email: 'a@example.com' })).resolves.toBeUndefined()
    await expect(confirmEmailVerification({ email: 'a@example.com', code: '123456' })).resolves.toBeUndefined()
  })

  it.each(['auth/login-id-recovery.response.json', 'auth/login-id-recovery.response--google-only.json'])(
    '%s: 아이디 찾기 요청 204·확인 200',
    async (name) => {
      const body = restExample<LoginIdRecoveryResponse>(name)
      server.use(
        http.post(url('/api/v1/auth/login-id-recovery'), () => new HttpResponse(null, { status: 204 })),
        http.post(url('/api/v1/auth/login-id-recovery/confirm'), () => HttpResponse.json(body)),
      )
      await expect(requestLoginIdRecovery({ email: 'a@example.com' })).resolves.toBeUndefined()
      await expect(confirmLoginIdRecovery({ email: 'a@example.com', code: '123456' })).resolves.toEqual(body)
    },
  )

  it('password-reset·confirm·complete, users/me/password·withdrawal: 204 본문 없음', async () => {
    signIn()
    server.use(
      http.post(url('/api/v1/auth/password-reset'), () => new HttpResponse(null, { status: 204 })),
      http.post(url('/api/v1/auth/password-reset/confirm'), () => new HttpResponse(null, { status: 204 })),
      http.post(url('/api/v1/auth/password-reset/complete'), () => new HttpResponse(null, { status: 204 })),
      http.put(url('/api/v1/users/me/password'), () => new HttpResponse(null, { status: 204 })),
      http.post(url('/api/v1/users/me/withdrawal'), () => new HttpResponse(null, { status: 204 })),
    )
    await expect(requestPasswordReset({ loginId: 'tester', email: 'a@example.com' })).resolves.toBeUndefined()
    await expect(confirmPasswordReset({ email: 'a@example.com', code: '123456' })).resolves.toBeUndefined()
    await expect(
      completePasswordReset({ email: 'a@example.com', code: '123456', newPassword: 'password2!' }),
    ).resolves.toBeUndefined()
    await expect(changePassword({ currentPassword: 'password1!', newPassword: 'password2!' })).resolves.toBeUndefined()
    await expect(withdraw({ currentPassword: 'password2!' })).resolves.toBeUndefined()
  })

  it('auth/signup.response', async () => {
    const body = restExample<SignupResponse>('auth/signup.response.json')
    server.use(http.post(url('/api/v1/auth/signup'), () => HttpResponse.json(body, { status: 201 })))
    await expect(
      signup({ loginId: 'tester', password: 'password1!', name: '홍길동', email: 'a@example.com' }),
    ).resolves.toEqual(body)
  })

  it.each(['users/me.response.json', 'users/me.response--minimal.json', 'users/me.response--google-only.json'])(
    '%s: getMe·updateMe',
    async (name) => {
      signIn()
      const body = restExample<UserResponse>(name)
      server.use(
        http.get(url('/api/v1/users/me'), () => HttpResponse.json(body)),
        http.patch(url('/api/v1/users/me'), () => HttpResponse.json(body)),
      )
      await expect(getMe()).resolves.toEqual(body)
      await expect(updateMe({ name: body.name })).resolves.toEqual(body)
    },
  )

  it('interviews/create-session·next-question·finish', async () => {
    signIn()
    const created = restExample<CreateSessionResponse>('interviews/create-session.response.json')
    const next = restExample<QuestionResponse>('interviews/next-question.response.json')
    const finished = restExample<FinishSessionResponse>('interviews/finish.response.json')
    const id = created.sessionId
    server.use(
      http.post(url(SESSIONS), () => HttpResponse.json(created, { status: 201 })),
      http.post(url(`${SESSIONS}/${id}/questions/next`), () => HttpResponse.json(next)),
      http.post(url(`${SESSIONS}/${id}/finish`), () => HttpResponse.json(finished, { status: 202 })),
    )
    await expect(createSession({ occupation: created.occupation, experience: created.experience })).resolves.toEqual(
      created,
    )
    await expect(requestNextQuestion(id)).resolves.toEqual(next)
    await expect(finishSession(id)).resolves.toEqual(finished)
  })

  it.each([
    'interviews/get-session.response--in-progress.json',
    'interviews/get-session.response--analyzing.json',
    'interviews/get-session.response--completed.json',
    'interviews/get-session.response--no-answer.json',
    'interviews/get-session.response--abandoned.json',
  ])('%s: getSession', async (name) => {
    signIn()
    const body = restExample<SessionDetailResponse>(name)
    server.use(http.get(url(`${SESSIONS}/${body.sessionId}`), () => HttpResponse.json(body)))
    await expect(getSession(body.sessionId)).resolves.toEqual(body)
  })

  it.each(['interviews/list-sessions.response.json', 'interviews/list-sessions.response--empty.json'])(
    '%s: getSessions',
    async (name) => {
      signIn()
      const body = restExample<PageResponse<SessionSummaryResponse>>(name)
      server.use(http.get(url(SESSIONS), () => HttpResponse.json(body)))
      await expect(getSessions()).resolves.toEqual(body)
    },
  )

  it('interviews/get-report.response: getReport', async () => {
    signIn()
    const body = restExample<ReportResponse>('interviews/get-report.response.json')
    server.use(http.get(url(`${SESSIONS}/${body.sessionId}/report`), () => HttpResponse.json(body)))
    await expect(getReport(body.sessionId)).resolves.toEqual(body)
  })

  it.each(examples.filter((e) => e.schema === 'common/error.response.schema.json').map((e) => e.name))(
    '%s: ApiError로 바꾼다 (code·message·traceId·fieldErrors[].message)',
    async (name) => {
      signIn()
      const body = restExample<ErrorResponse>(name)
      // 401은 토큰 갱신을 시도하므로 auth: false로 원 응답을 그대로 본다
      server.use(http.get(url(body.path), () => HttpResponse.json(body, { status: body.status })))
      const error = await apiFetch(body.path, { auth: false }).catch((e: unknown) => e)
      expect(isApiError(error)).toBe(true)
      expect(error).toMatchObject({
        status: body.status,
        code: body.code,
        message: body.message,
        traceId: body.traceId,
        fieldErrors: body.fieldErrors ?? [],
      })
    },
  )

  describe('SSE notifications', () => {
    const stops: (() => void)[] = []
    afterEach(() => stops.splice(0).forEach((stop) => stop()))

    it('sse-connected·sse-report-ready·sse-report-failed data를 이벤트로 전달한다', async () => {
      signIn()
      const sse = mockSse()
      const events: NotificationEvent[] = []
      const connected: boolean[] = []
      stops.push(subscribeNotifications({ onEvent: (e) => events.push(e), onConnected: () => connected.push(true) }))
      await vi.waitFor(() => expect(connected).toHaveLength(1))
      expect(sseDataViolation('CONNECTED', restExample('notifications/sse-connected.data.json'))).toBeNull()

      const ready = restExample('notifications/sse-report-ready.data.json')
      const failed = restExample('notifications/sse-report-failed.data.json')
      sse.latest().send('REPORT_READY', ready, 'evt-1')
      sse.latest().send('REPORT_FAILED', failed, 'evt-2')
      await vi.waitFor(() => expect(events).toHaveLength(2))
      expect(events).toEqual([
        { type: 'REPORT_READY', id: 'evt-1', data: ready },
        { type: 'REPORT_FAILED', id: 'evt-2', data: failed },
      ])
    })
  })
})

describe('계약 예시를 화면이 그대로 그린다', () => {
  function renderAt(path: string) {
    const router = createMemoryRouter(routes, { initialEntries: [path] })
    render(<RouterProvider router={router} />)
  }

  it('리포트 대시보드: get-session--completed + get-report', async () => {
    signInAsUser()
    const session = restExample<SessionDetailResponse>('interviews/get-session.response--completed.json')
    const report = restExample<ReportResponse>('interviews/get-report.response.json')
    expect(report.sessionId).toBe(session.sessionId)
    server.use(
      http.get(url(`${SESSIONS}/${session.sessionId}`), () => HttpResponse.json(session)),
      http.get(url(`${SESSIONS}/${session.sessionId}/report`), () => HttpResponse.json(report)),
    )
    renderAt(`/report/${session.sessionId}`)
    expect(await screen.findByRole('img', { name: `종합 점수 ${report.totalScore}점` })).toBeInTheDocument()
    const categories = screen.getByRole('list', { name: '범주별 점수' })
    expect(within(categories).getAllByRole('listitem')).toHaveLength(4)
    expect(screen.getByText(report.overallFeedback)).toBeInTheDocument()
    // SKIPPED 문항(score null)은 점수 없음으로 표시한다
    expect(screen.getByText('점수 없음')).toBeInTheDocument()
  })

  it('면접 이력: list-sessions (totalScore null 포함)', async () => {
    signInAsUser()
    const body = restExample<PageResponse<SessionSummaryResponse>>('interviews/list-sessions.response.json')
    server.use(http.get(url(SESSIONS), () => HttpResponse.json(body)))
    renderAt('/history')
    const scored = body.content.find((s) => s.totalScore !== null)
    expect(scored).toBeDefined()
    expect(await screen.findAllByText(String(scored?.totalScore))).not.toHaveLength(0)
  })
})

describe('계약 위반은 실패한다 (음성 확인)', () => {
  const objectExamples = examples.filter(
    (e) => typeof e.data === 'object' && e.data !== null && Object.keys(e.data).length > 0,
  )

  it.each(objectExamples.map((e) => [e.name, e] as const))('%s에서 필수 필드를 빼면 위반이다', (_, example) => {
    const [first] = Object.keys(example.data as object)
    const { [first]: _removed, ...rest } = example.data as Record<string, unknown>
    void _removed
    expect(contractViolation(example.schema, rest)).toMatch(/must have required property/)
  })

  it('타입을 바꾸면 위반이다 (totalScore 문자열)', () => {
    const report = restExample<ReportResponse>('interviews/get-report.response.json')
    expect(contractViolation('interviews/get-report.response.schema.json', { ...report, totalScore: '87.5' })).toMatch(
      /totalScore must be number/,
    )
  })

  it('범주 점수 null은 위반이다', () => {
    const report = reportResponse()
    const data = { ...report, categoryScores: { ...report.categoryScores, logic: null } }
    expect(contractViolation('interviews/get-report.response.schema.json', data)).toMatch(/logic must be number/)
  })

  it('추가 필드는 위반이다', () => {
    expect(contractViolation('auth/token.response.schema.json', { ...tokenResponse(), extra: 1 })).toMatch(
      /must NOT have additional properties/,
    )
  })

  it('REST createdAt에 오프셋이 있으면, 오류 timestamp에 오프셋이 없으면 위반이다', () => {
    expect(
      contractViolation('users/me.response.schema.json', { ...meResponse, createdAt: '2026-12-01T09:00:00+09:00' }),
    ).toMatch(/createdAt must match pattern/)
    expect(
      contractViolation('common/error.response.schema.json', {
        ...errorBody(401, 'UNAUTHORIZED', '인증 필요'),
        timestamp: '2026-12-11T09:00:00',
      }),
    ).toMatch(/timestamp must/)
  })

  it('fieldErrors는 INVALID_INPUT일 때만, 항목은 field·message다 (reason 아님)', () => {
    expect(
      contractViolation(
        'common/error.response.schema.json',
        errorBody(409, 'DUPLICATE_EMAIL', '중복', [{ field: 'email', message: '중복' }]),
      ),
    ).toMatch(/code must be equal to constant/)
    expect(
      contractViolation('common/error.response.schema.json', {
        ...errorBody(400, 'INVALID_INPUT', '입력값 오류'),
        fieldErrors: [{ field: 'email', reason: '형식' }],
      }),
    ).toMatch(/must have required property 'message'/)
  })

  describe('목 응답 가드', () => {
    const req = (method: string, path: string) => new Request(url(path), { method })

    it('계약과 다른 목 응답을 찾는다', async () => {
      await expect(
        mockedResponseViolation(req('GET', '/api/v1/users/me'), HttpResponse.json({ userId: 1 })),
      ).resolves.toMatch(/users\/me\.response\.schema\.json/)
      await expect(mockedResponseViolation(req('POST', SESSIONS), HttpResponse.json(sessionResponse))).resolves.toMatch(
        /계약의 성공 상태 코드는 201/,
      )
      await expect(
        mockedResponseViolation(req('POST', `${SESSIONS}/42/answers`), HttpResponse.json({}, { status: 202 })),
      ).resolves.toMatch(/본문이 없어야 한다/)
      await expect(
        mockedResponseViolation(
          req('GET', '/api/v1/a'),
          HttpResponse.json({ code: 'NOPE', message: 'x' }, { status: 400 }),
        ),
      ).resolves.toMatch(/error\.response\.schema\.json/)
      // 계약에 없는 경로(오타·숫자가 아닌 id)는 건너뛰지 않는다
      await expect(
        mockedResponseViolation(req('GET', `${SESSIONS}/abc/report`), HttpResponse.json(reportResponse())),
      ).resolves.toMatch(/계약에 없는 경로/)
      // Content-Type이 JSON이 아니어도 JSON으로 읽히는 오류 본문은 검사한다
      await expect(
        mockedResponseViolation(req('GET', '/api/v1/a'), new HttpResponse('{"code":"NOPE"}', { status: 409 })),
      ).resolves.toMatch(/error\.response\.schema\.json/)
      // 오류 본문 status와 HTTP 상태 코드가 다르면 위반이다
      await expect(
        mockedResponseViolation(
          req('GET', '/api/v1/a'),
          HttpResponse.json(errorBody(400, 'REPORT_NOT_READY', '아직'), { status: 409 }),
        ),
      ).resolves.toMatch(/HTTP 상태 코드와 다르다/)
    })

    it('계약에 맞거나 계약 밖 경로면 통과한다', async () => {
      await expect(
        mockedResponseViolation(req('GET', '/api/v1/users/me'), HttpResponse.json(meResponse)),
      ).resolves.toBeNull()
      await expect(
        mockedResponseViolation(req('POST', `${SESSIONS}/42/answers`), new HttpResponse(null, { status: 202 })),
      ).resolves.toBeNull()
      await expect(
        mockedResponseViolation(req('GET', '/api/v1/a'), HttpResponse.json({ ok: true })),
      ).resolves.toBeNull()
    })

    it('SSE send는 계약과 다른 data를 거부한다', () => {
      const { connection } = openSseStream(req('GET', '/api/v1/notifications/subscribe'))
      expect(() => connection.send('REPORT_READY', { sessionId: 1 })).toThrow(/sse-report-ready/)
      connection.close()
    })
  })
})
