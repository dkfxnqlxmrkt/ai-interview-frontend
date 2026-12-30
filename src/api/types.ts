// 계정·면접 API 요청·응답 타입. 필드 이름·타입·nullable은 Confluence 3-2(REST·SSE API) 그대로 쓴다.
// 기계 검증 원본은 backend 계약(src/test/resources/contracts/rest, JSON Schema)이다. 타입을 직접 대조하지는 않고,
// 이 타입으로 쓴 목 응답(src/test/setup.ts 가드)과 계약 예시 처리(src/test/contracts.test.tsx)로 확인한다.
// 화면에서 같은 타입을 다시 정의하지 않고 이 모듈을 가져다 쓴다.

// ---------------------------------------------------------------------------
// 공통 에러 (3-2 문서 1-3)
// ---------------------------------------------------------------------------

/** 서버가 내려주는 에러 코드 (3-2 문서 1-3, 2-4) */
export type ErrorCode =
  | 'INVALID_INPUT'
  | 'UNAUTHORIZED'
  | 'INVALID_TOKEN'
  | 'INVALID_CREDENTIALS'
  | 'INVALID_AUTHORIZATION_CODE'
  // 가입 이메일 인증 (3-2 문서 1-6)
  | 'INVALID_VERIFICATION_CODE'
  | 'VERIFICATION_CODE_EXPIRED'
  | 'VERIFICATION_ATTEMPTS_EXCEEDED'
  | 'EMAIL_VERIFICATION_TOO_FREQUENT'
  | 'EMAIL_NOT_VERIFIED'
  | 'EMAIL_SEND_FAILED'
  // Google 계정 연결 확인 (3-2 문서 1-7)
  | 'INVALID_OAUTH2_LINK_TOKEN'
  // 비밀번호 변경 (3-2 문서 1-8)
  | 'INVALID_CURRENT_PASSWORD'
  | 'PASSWORD_NOT_SET'
  // 회원 탈퇴 (3-2 문서 1-9)
  | 'EMAIL_MISMATCH'
  | 'FORBIDDEN'
  | 'USER_NOT_FOUND'
  | 'NOT_FOUND'
  | 'SESSION_NOT_FOUND'
  | 'QA_LOG_NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'DUPLICATE_LOGIN_ID'
  | 'DUPLICATE_EMAIL'
  | 'DUPLICATE_PHONE_NUMBER'
  | 'OAUTH2_EMAIL_NOT_VERIFIED'
  | 'UNSUPPORTED_OAUTH2_PROVIDER'
  | 'INVALID_SESSION_STATUS'
  | 'ANSWER_ALREADY_SUBMITTED'
  | 'PREVIOUS_ANSWER_REQUIRED'
  | 'QUESTION_LIMIT_REACHED'
  | 'REPORT_NOT_READY'
  | 'ACCOUNT_LOCKED'
  | 'INTERNAL_ERROR'
  | 'AI_WORKER_UNAVAILABLE'
  | 'AI_WORKER_TIMEOUT'

export type FieldError = {
  field: string
  message: string
}

/** 공통 에러 응답 본문 */
export type ErrorResponse = {
  /** ISO-8601, 오프셋 포함 */
  timestamp: string
  status: number
  code: ErrorCode
  /** 사용자에게 보여줄 수 있는 한국어 문구 */
  message: string
  path: string
  /** 응답 헤더 X-Trace-Id와 같은 값 */
  traceId: string
  /** INVALID_INPUT일 때만 포함 */
  fieldErrors?: FieldError[]
}

// ---------------------------------------------------------------------------
// 인증 (3-2 문서 1장)
// ---------------------------------------------------------------------------

/** 로그인·재발급·OAuth 코드 교환·연결 확인 공통 응답. Refresh Token은 본문이 아니라 HttpOnly 쿠키로 온다 (3-2 문서 1-1) */
export type TokenResponse = {
  accessToken: string
  tokenType: 'Bearer'
  /** Access Token 유효 시간(초) */
  expiresIn: number
}

export type SignupRequest = {
  /** 영문·숫자·_ 4~50자 */
  loginId: string
  /** 8~64자 */
  password: string
  /** 최대 100자 */
  name: string
  /** 이메일 형식, 최대 255자 */
  email: string
}

export type SignupResponse = {
  userId: number
}

export type LoginRequest = {
  loginId: string
  password: string
  /** 로그인 상태 유지 (선택, 생략하면 false). 유지: 미사용 1일·최대 7일, 아니면 미사용 2시간·최대 12시간 */
  rememberMe?: boolean
}

export type OAuthTokenRequest = {
  code: string
}

/** 가입 인증 코드 발송 (3-2 문서 1-6) → 204 */
export type EmailVerificationRequest = {
  email: string
}

/** 가입 인증 코드 확인 (3-2 문서 1-6) → 204 */
export type EmailVerificationConfirmRequest = {
  email: string
  /** 숫자 6자리 */
  code: string
}

/** 아이디 찾기 코드 확인 응답 (3-2 문서 1-8) */
export type LoginIdRecoveryResponse = {
  /** Google로만 가입한 계정이면 null */
  loginId: string | null
  /** 연결된 소셜 로그인 제공자 (예: GOOGLE). 없으면 빈 배열 */
  oauthProviders: string[]
}

/** 비밀번호 재설정 코드 요청 (3-2 문서 1-8) → 204. 아이디와 이메일이 같은 계정일 때만 메일이 간다 */
export type PasswordResetRequest = {
  loginId: string
  email: string
}

/** 비밀번호 재설정 완료 (3-2 문서 1-8) → 204. 확인한 코드를 다시 보낸다 */
export type PasswordResetCompleteRequest = {
  email: string
  code: string
  /** 8~64자 (가입과 같음) */
  newPassword: string
}

/** 비밀번호 변경 (3-2 문서 1-8) → 204 */
export type ChangePasswordRequest = {
  currentPassword: string
  newPassword: string
}

/** 회원 탈퇴 본인 확인 (3-2 문서 1-9) → 204. hasPassword면 현재 비밀번호, 아니면 자기 이메일(대소문자까지 같아야 함) */
export type WithdrawalRequest = { currentPassword: string } | { email: string }

/** Google 계정 연결 확인 (3-2 문서 1-7) → 200 TokenResponse */
export type OAuthLinkRequest = {
  /** /oauth2/callback?linkToken= 값 (유효 10분) */
  linkToken: string
  /** 기존 계정 비밀번호 */
  password: string
  /** 로그인 상태 유지 (선택, 생략하면 false) */
  rememberMe?: boolean
}

export type UserRole = 'ROLE_USER' | 'ROLE_ADMIN'

/** 소셜 연동 1건 (3-2 문서 1-5) */
export type OAuthConnection = {
  /** 제공자 이름 (예: GOOGLE) */
  provider: string
  /** 연동일. 오프셋 없는 LocalDateTime 문자열 */
  connectedAt: string
}

/** 성별 (M 남성, F 여성) */
export type Gender = 'M' | 'F'

/** GET·PATCH /api/v1/users/me 응답 (3-2 문서 1-5) */
export type UserResponse = {
  userId: number
  name: string
  email: string
  phoneNumber: string | null
  /** YYYY-MM-DD */
  birthDate: string | null
  gender: Gender | null
  role: UserRole
  /** 오프셋 없는 LocalDateTime 문자열 */
  createdAt: string
  /** 소셜 연동 목록. 연동일 오름차순, 없으면 빈 배열 (null 아님) */
  oauthConnections: OAuthConnection[]
  /** 비밀번호가 있는지. Google로만 가입한 계정이면 false (비밀번호 변경 메뉴를 숨긴다) */
  hasPassword: boolean
}

/**
 * PATCH /api/v1/users/me 요청 (JSON Merge Patch). 바꾸지 않을 항목은 빼고, null을 보내면 삭제한다.
 * name은 삭제할 수 없다(null이면 400). 위반 시 400 INVALID_INPUT(fieldErrors),
 * 전화번호를 다른 계정이 쓰는 값으로 바꾸면 409 DUPLICATE_PHONE_NUMBER
 */
export type UpdateUserRequest = {
  /** 1~100자 */
  name?: string
  /** 숫자와 - 9~20자, null이면 삭제 */
  phoneNumber?: string | null
  /** YYYY-MM-DD, 과거 날짜, null이면 삭제 */
  birthDate?: string | null
  /** null이면 삭제 */
  gender?: Gender | null
}

// ---------------------------------------------------------------------------
// 면접 세션 (3-2 문서 2장)
// ---------------------------------------------------------------------------

/** AI Hub 직군 코드 */
export type Occupation = 'BM' | 'SM' | 'PS' | 'RND' | 'ICT' | 'ARD' | 'MM'

export type Experience = 'NEW' | 'EXPERIENCED'

export type QuestionType = 'MAIN' | 'FOLLOW_UP'

/**
 * - NO_ANSWER: 내용이 있는 답변 없이 끝난 면접. 최종 상태이며 리포트·알림·재분석이 없다
 * - ABANDONED: 시작 후 24시간 안에 끝내지 않은 면접(서버가 계산). 이어하기·리포트가 없다
 */
export type SessionStatus = 'IN_PROGRESS' | 'ANALYZING' | 'COMPLETED' | 'FAILED' | 'NO_ANSWER' | 'ABANDONED'

export type Question = {
  /** 답변 제출 시 그대로 보낸다 */
  qaLogId: number
  /** 1부터 */
  step: number
  questionType: QuestionType
  questionText: string
}

export type CreateSessionRequest = {
  occupation: Occupation
  experience: Experience
}

/** POST /api/v1/interviews/sessions 201 응답 */
export type CreateSessionResponse = {
  sessionId: number
  status: SessionStatus
  occupation: Occupation
  experience: Experience
  /** 세션당 최대 문항 수. 하드코딩하지 않고 이 값을 쓴다 */
  maxQuestions: number
  question: Question
}

/** POST .../questions/next 200 응답. 세션 생성 응답의 question과 같은 형식 */
export type QuestionResponse = Question

/** 문항별 답변 분석 상태 (backend AnalysisStatus). SKIPPED는 종료 시 미답변 문항 */
export type AnalysisStatus = 'PENDING' | 'ANALYZING' | 'COMPLETED' | 'FAILED' | 'SKIPPED'

/** POST /api/v1/interviews/sessions/{sessionId}/answers 요청. 성공하면 202 본문 없음 */
export type SubmitAnswerRequest = {
  qaLogId: number
  /** 0~5,000자. 빈 문자열은 무응답으로 허용 */
  answerText: string
  /** 답변에 걸린 시간(초), 정수 0~120 */
  answerTimeSec: number
}

/** POST /api/v1/interviews/sessions/{sessionId}/finish 202 응답. status는 ANALYZING, 내용이 있는 답변이 없으면 NO_ANSWER */
export type FinishSessionResponse = {
  sessionId: number
  status: SessionStatus
}

export type QaLogDetail = {
  qaLogId: number
  step: number
  questionType: QuestionType
  questionText: string
  /** 미답변 문항이면 null */
  answerText: string | null
  /** 미답변 문항이면 0 (null 아님) */
  answerTimeSec: number
  /** 미답변 문항은 PENDING(진행 중) 또는 SKIPPED(종료 후) */
  analysisStatus: AnalysisStatus
  /** COMPLETED 전에는 항상 null (실전 모드) */
  score: number | null
  aiFeedback: string | null
}

/** GET /api/v1/interviews/sessions/{sessionId} 200 응답 */
export type SessionDetailResponse = {
  sessionId: number
  occupation: Occupation
  experience: Experience
  status: SessionStatus
  /** 세션당 최대 문항 수 */
  maxQuestions: number
  /** 마지막 문항의 남은 답변 시간(초, 0 이상의 정수). IN_PROGRESS가 아니거나 마지막 문항에 이미 답변했으면 null */
  answerRemainingSec: number | null
  /** 오프셋 없는 LocalDateTime 문자열 */
  createdAt: string
  finishedAt: string | null
  completedAt: string | null
  qaLogs: QaLogDetail[]
}

// ---------------------------------------------------------------------------
// 리포트·이력 (3-2 문서 2-2)
// ---------------------------------------------------------------------------

/** 페이징 응답 공통 형식 (backend PageResponse) */
export type PageResponse<T> = {
  content: T[]
  /** 0부터 */
  page: number
  size: number
  totalElements: number
  totalPages: number
}

/** GET /api/v1/interviews/sessions 목록 항목 (생성일 내림차순) */
export type SessionSummaryResponse = {
  sessionId: number
  occupation: Occupation
  experience: Experience
  status: SessionStatus
  /** 리포트가 없으면 null */
  totalScore: number | null
  /** 출제 문항 수 (SKIPPED 포함) */
  questionCount: number
  /** 오프셋 없는 LocalDateTime 문자열 */
  createdAt: string
  completedAt: string | null
}

/** 범주별 점수 (각 0~100). 리포트가 있으면 네 값 모두 있다 (계약 rest/interviews/get-report) */
export type CategoryScores = {
  /** 직무 전문성 */
  expertise: number
  /** 논리성 */
  logic: number
  /** 전달력 */
  communication: number
  /** 태도·인성 */
  attitude: number
}

/** 리포트 문항. SKIPPED 문항도 포함되며 score·aiFeedback은 null */
export type ReportItem = {
  step: number
  questionType: QuestionType
  questionText: string
  answerText: string | null
  analysisStatus: AnalysisStatus
  score: number | null
  aiFeedback: string | null
  /** 모범 답안 요약. 근거가 없으면 null */
  idealAnswerSummary: string | null
}

/** GET /api/v1/interviews/sessions/{sessionId}/report 200 응답. 아직 없으면 409 REPORT_NOT_READY */
export type ReportResponse = {
  reportId: number
  sessionId: number
  /** 0~100 */
  totalScore: number
  categoryScores: CategoryScores
  overallFeedback: string
  strengths: string[]
  weaknesses: string[]
  /** 오프셋 없는 LocalDateTime 문자열 */
  createdAt: string
  items: ReportItem[]
}

// ---------------------------------------------------------------------------
// SSE 알림 (3-2 문서 2-3)
// ---------------------------------------------------------------------------

/** SSE event 이름 */
export type NotificationEventName = 'CONNECTED' | 'REPORT_READY' | 'REPORT_FAILED'

/** REPORT_READY data */
export type ReportReadyData = {
  sessionId: number
  reportId: number
  totalScore: number
}

/** REPORT_FAILED data (DLQ 또는 10분 분석 타임아웃) */
export type ReportFailedData = {
  sessionId: number
}
