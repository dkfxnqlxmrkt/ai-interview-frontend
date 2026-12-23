/// <reference types="node" />
// backend 계약(JSON Schema 2020-12)으로 목 응답을 검증한다 (AIS-31).
// 계약 원본: ai-interview-backend/src/test/resources/contracts (README.md). 이 레포는 읽기만 한다.
// 경로는 CONTRACTS_DIR로 덮어쓸 수 있고, 기본은 워크스페이스·CI 공통 구조인 ../ai-interview-backend/...다.
// 폴더가 없으면 조용히 건너뛰지 않고 실패한다.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import Ajv2020, { type ErrorObject, type ValidateFunction } from 'ajv/dist/2020'
import addFormats from 'ajv-formats'

// vitest는 레포 루트(vite.config.ts 위치)에서 돈다. jsdom 환경의 import.meta.url은 file:이 아니라 쓰지 않는다
const repoRoot = process.cwd()

export const CONTRACTS_DIR = resolve(
  repoRoot,
  process.env.CONTRACTS_DIR ?? '../ai-interview-backend/src/test/resources/contracts',
)

/** frontend가 쓰는 영역: REST 응답·SSE data·공통 오류 */
export const REST_DIR = join(CONTRACTS_DIR, 'rest')

/** 계약 rest/ 폴더가 없으면 예외 (건너뛰지 않는다) */
export function assertContractsDir(restDir = REST_DIR) {
  if (!existsSync(restDir) || !statSync(restDir).isDirectory()) {
    throw new Error(
      `계약 폴더가 없다: ${restDir}\n` +
        'backend 레포를 ../ai-interview-backend에 두거나 CONTRACTS_DIR로 contracts 폴더를 지정한다.',
    )
  }
}

// 스키마에 비표준 주석 키워드 x-source가 있어 strict를 끈다. format은 ajv-formats로 검사한다.
const ajv = new Ajv2020({ strict: false, allErrors: true })
addFormats(ajv)

const validators = new Map<string, ValidateFunction>()

/** rest/ 기준 상대 경로의 스키마 (예: 'auth/token.response.schema.json') */
export function restSchema(schemaPath: string): ValidateFunction {
  const cached = validators.get(schemaPath)
  if (cached) return cached
  assertContractsDir()
  const file = join(REST_DIR, schemaPath)
  if (!existsSync(file)) throw new Error(`계약 스키마가 없다: ${file}`)
  const validate = ajv.compile(JSON.parse(readFileSync(file, 'utf8')) as object)
  validators.set(schemaPath, validate)
  return validate
}

function formatErrors(errors: ErrorObject[] | null | undefined): string {
  return (errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message ?? ''}`.trim()).join('; ')
}

/** 위반이면 오류 문구, 맞으면 null */
export function contractViolation(schemaPath: string, data: unknown): string | null {
  const validate = restSchema(schemaPath)
  return validate(data) ? null : `${schemaPath}: ${formatErrors(validate.errors)}`
}

// ---------------------------------------------------------------------------
// 요청 → 응답 스키마 매핑 (README 표)
// ---------------------------------------------------------------------------

const ID = '\\d+'
const SESSIONS = '/api/v1/interviews/sessions'

type Route = { method: string; path: RegExp; status: number; schema: string | null }

/** schema null: 본문이 없는 응답 (답변 제출 202, 로그아웃·이메일 인증 204) */
const ROUTES: Route[] = [
  {
    method: 'POST',
    path: /^\/api\/v1\/auth\/(login|refresh|oauth2\/token|oauth2\/link)$/,
    status: 200,
    schema: 'auth/token',
  },
  { method: 'POST', path: /^\/api\/v1\/auth\/signup$/, status: 201, schema: 'auth/signup' },
  { method: 'POST', path: /^\/api\/v1\/auth\/logout$/, status: 204, schema: null },
  { method: 'POST', path: /^\/api\/v1\/auth\/email-verifications(\/confirm)?$/, status: 204, schema: null },
  {
    method: 'POST',
    path: /^\/api\/v1\/auth\/(login-id-recovery|password-reset(\/confirm|\/complete)?)$/,
    status: 204,
    schema: null,
  },
  {
    method: 'POST',
    path: /^\/api\/v1\/auth\/login-id-recovery\/confirm$/,
    status: 200,
    schema: 'auth/login-id-recovery',
  },
  { method: 'PUT', path: /^\/api\/v1\/users\/me\/password$/, status: 204, schema: null },
  { method: 'POST', path: /^\/api\/v1\/users\/me\/withdrawal$/, status: 204, schema: null },
  { method: 'GET', path: /^\/api\/v1\/users\/me$/, status: 200, schema: 'users/me' },
  { method: 'PATCH', path: /^\/api\/v1\/users\/me$/, status: 200, schema: 'users/me' },
  { method: 'POST', path: new RegExp(`^${SESSIONS}$`), status: 201, schema: 'interviews/create-session' },
  { method: 'GET', path: new RegExp(`^${SESSIONS}$`), status: 200, schema: 'interviews/list-sessions' },
  { method: 'GET', path: new RegExp(`^${SESSIONS}/${ID}$`), status: 200, schema: 'interviews/get-session' },
  { method: 'GET', path: new RegExp(`^${SESSIONS}/${ID}/report$`), status: 200, schema: 'interviews/get-report' },
  {
    method: 'POST',
    path: new RegExp(`^${SESSIONS}/${ID}/questions/next$`),
    status: 200,
    schema: 'interviews/next-question',
  },
  { method: 'POST', path: new RegExp(`^${SESSIONS}/${ID}/finish$`), status: 202, schema: 'interviews/finish' },
  { method: 'POST', path: new RegExp(`^${SESSIONS}/${ID}/answers$`), status: 202, schema: null },
]

/** SSE 구독 (text/event-stream, 스키마는 data 단위로 server.ts가 검사한다) */
const SSE_PATH = /^\/api\/v1\/notifications\/subscribe$/

/**
 * 계약에 없는 가짜 경로: client.test 등이 apiFetch 동작만 볼 때 쓰는 한 단계 경로(/api/v1/a, /api/v1/x).
 * 그 외 계약에 없는 /api 경로(오타, 숫자가 아닌 id, 매핑하지 않은 새 API)는 위반으로 본다
 */
const FAKE_PATH = /^\/api\/v1\/[a-z]$/

export type ResponseContract =
  | { kind: 'schema'; schema: string }
  | { kind: 'no-body' }
  /** 계약에 있는 경로인데 성공 상태 코드가 다르다 */
  | { kind: 'wrong-status'; expected: number }
  /** 계약에 없는 /api 경로 */
  | { kind: 'unknown-path' }
  /** 검사하지 않음 (/api 밖, SSE 스트림, 가짜 경로) */
  | { kind: 'none' }

const ERROR_SCHEMA = 'common/error.response.schema.json'

export function responseContract(method: string, pathname: string, status: number): ResponseContract {
  if (!pathname.startsWith('/api/')) return { kind: 'none' }
  if (status >= 400) return { kind: 'schema', schema: ERROR_SCHEMA }
  if (SSE_PATH.test(pathname) || FAKE_PATH.test(pathname)) return { kind: 'none' }
  const route = ROUTES.find((r) => r.method === method && r.path.test(pathname))
  if (!route) return { kind: 'unknown-path' }
  if (route.status !== status) return { kind: 'wrong-status', expected: route.status }
  return route.schema === null
    ? { kind: 'no-body' }
    : { kind: 'schema', schema: `${route.schema}.response.schema.json` }
}

const NOT_JSON = Symbol('not-json')

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return NOT_JSON
  }
}

/** MSW가 돌려준 목 응답 하나를 계약으로 검사한다. 위반이면 오류 문구 */
export async function mockedResponseViolation(request: Request, response: Response): Promise<string | null> {
  // HttpResponse.error()(네트워크 오류 흉내)는 본문이 없다
  if (response.type === 'error' || response.status === 0) return null
  const { pathname } = new URL(request.url)
  const contract = responseContract(request.method, pathname, response.status)
  if (contract.kind === 'none') return null
  const label = `${request.method} ${pathname} ${response.status}`
  if (contract.kind === 'unknown-path') {
    return `${label}: 계약에 없는 경로다 (src/test/contracts.ts ROUTES에 추가하거나 가짜 경로 /api/v1/a를 쓴다)`
  }
  if (contract.kind === 'wrong-status') return `${label}: 계약의 성공 상태 코드는 ${contract.expected}다`
  const text = await response.clone().text()
  if (contract.kind === 'no-body') return text === '' ? null : `${label}: 본문이 없어야 한다`
  const body = parseJson(text)
  if (body === NOT_JSON) {
    // 오류 처리 테스트(502 HTML 등)는 JSON이 아닌 오류 본문을 일부러 쓴다. JSON으로 읽히면 Content-Type과 관계없이 검사한다
    return response.status >= 400 ? null : `${label}: JSON 본문이 아니다`
  }
  const violation = contractViolation(contract.schema, body)
  if (violation) return `${label} → ${violation}`
  if (contract.schema === ERROR_SCHEMA && (body as { status?: unknown }).status !== response.status) {
    return `${label}: 오류 본문 status가 HTTP 상태 코드와 다르다`
  }
  return null
}

// ---------------------------------------------------------------------------
// SSE data
// ---------------------------------------------------------------------------

const SSE_SCHEMAS: Record<string, string> = {
  CONNECTED: 'notifications/sse-connected.data.schema.json',
  REPORT_READY: 'notifications/sse-report-ready.data.schema.json',
  REPORT_FAILED: 'notifications/sse-report-failed.data.schema.json',
}

/** SSE 목 이벤트 data 검사. 계약에 없는 이벤트 이름은 null(검사 안 함) */
export function sseDataViolation(event: string, data: unknown): string | null {
  const schema = SSE_SCHEMAS[event]
  if (!schema) return null
  const violation = contractViolation(schema, data)
  return violation && `SSE ${event} → ${violation}`
}

// ---------------------------------------------------------------------------
// 예시 (rest/examples/**)
// ---------------------------------------------------------------------------

export type ContractExample = {
  /** rest/examples 기준 상대 경로 (예: 'interviews/get-session.response--analyzing.json') */
  name: string
  /** rest/ 기준 스키마 경로 (README "예시 → 스키마 규칙") */
  schema: string
  data: unknown
}

function listJson(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return listJson(full)
    return entry.name.endsWith('.json') ? [full] : []
  })
}

export function restExamples(): ContractExample[] {
  assertContractsDir()
  const examplesDir = join(REST_DIR, 'examples')
  return listJson(examplesDir).map((file) => {
    const name = relative(examplesDir, file).split(sep).join('/')
    const schema = name.replace(/(--[^/]+)?\.json$/, '.schema.json')
    return { name, schema, data: JSON.parse(readFileSync(file, 'utf8')) as unknown }
  })
}

/** 예시 하나 (없으면 실패). 경로는 rest/examples 기준 */
export function restExample<T = unknown>(name: string): T {
  const example = restExamples().find((e) => e.name === name)
  if (!example) throw new Error(`계약 예시가 없다: rest/examples/${name}`)
  return example.data as T
}

/** rest/ 아래의 모든 스키마 파일 (rest/ 기준 상대 경로) */
export function restSchemaFiles(): string[] {
  assertContractsDir()
  return listJson(REST_DIR)
    .map((file) => relative(REST_DIR, file).split(sep).join('/'))
    .filter((name) => name.endsWith('.schema.json'))
}
