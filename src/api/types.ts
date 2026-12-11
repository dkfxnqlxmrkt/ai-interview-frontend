// Core API 요청·응답 타입. 필드 이름·타입·nullable은 Confluence 3-2(REST·SSE API) 그대로 쓴다.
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
  | 'FORBIDDEN'
  | 'USER_NOT_FOUND'
  | 'NOT_FOUND'
  | 'SESSION_NOT_FOUND'
  | 'QA_LOG_NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'DUPLICATE_LOGIN_ID'
  | 'DUPLICATE_EMAIL'
  | 'DUPLICATE_PHONE_NUMBER'
  // backend ErrorCode에는 있으나 contracts.md 1-4 표에는 없는 코드 (OAuth 연결 관련)
  | 'OAUTH2_EMAIL_NOT_VERIFIED'
  | 'UNSUPPORTED_OAUTH2_PROVIDER'
  | 'INVALID_SESSION_STATUS'
  | 'ANSWER_ALREADY_SUBMITTED'
  | 'PREVIOUS_ANSWER_REQUIRED'
  | 'QUESTION_LIMIT_REACHED'
  | 'NO_ANSWER_SUBMITTED'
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

/** 로그인·재발급·OAuth 코드 교환 공통 응답 */
export type TokenResponse = {
  accessToken: string
  refreshToken: string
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
}

export type RefreshRequest = {
  refreshToken: string
}

export type OAuthTokenRequest = {
  code: string
}

export type UserRole = 'ROLE_USER' | 'ROLE_ADMIN'

/** GET /api/v1/users/me 응답 (backend UserController.UserResponse 기준, 3-2 추가 예정) */
export type UserResponse = {
  userId: number
  name: string
  email: string
  phoneNumber: string | null
  /** YYYY-MM-DD */
  birthDate: string | null
  gender: string | null
  role: UserRole
  /** 오프셋 없는 LocalDateTime 문자열 */
  createdAt: string
}

// ---------------------------------------------------------------------------
// 면접 세션 (3-2 문서 2장)
// ---------------------------------------------------------------------------

/** AI Hub 직군 코드 */
export type Occupation = 'BM' | 'SM' | 'PS' | 'RND' | 'ICT' | 'ARD' | 'MM'

export type Experience = 'NEW' | 'EXPERIENCED'

export type QuestionType = 'MAIN' | 'FOLLOW_UP'

export type SessionStatus = 'IN_PROGRESS' | 'ANALYZING' | 'COMPLETED' | 'FAILED'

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
