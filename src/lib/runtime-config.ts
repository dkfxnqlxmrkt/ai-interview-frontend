// 런타임 설정. 컨테이너가 시작할 때 /config.js에 window.__APP_CONFIG__를 써 넣고,
// index.html이 앱 번들보다 먼저 읽는다(docs/docker.md). 이미지 하나를 환경마다 재사용하기 위해서다.
// API 주소 우선순위: 런타임 config.js → 빌드 시점 VITE_API_BASE_URL → http://localhost:5173
// 계정·면접·알림 API를 주소 하나로 부르므로, 경로를 나눠 주는 화면 출처(dev 프록시·compose nginx·Ingress)여야 한다.
// Google 로그인 시작 주소 우선순위: 런타임 oauth2BaseUrl → 빌드 시점 VITE_OAUTH2_BASE_URL → API 주소(로컬 기본값이면 http://localhost:8080)

export const DEFAULT_API_BASE_URL = 'http://localhost:5173'
/** 로컬 계정 서비스. Google에 등록한 주소이고, 로컬 화면 출처(5173)는 /oauth2를 넘기지 않는다 */
export const DEFAULT_OAUTH2_BASE_URL = 'http://localhost:8080'

/** http(s) 절대 URL이면 끝 슬래시를 뺀 값을, 아니면 undefined를 돌려준다. */
export function normalizeBaseUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return undefined
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  if (url.username || url.password || url.search || url.hash) return undefined
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
}

/** 런타임 설정 객체(window.__APP_CONFIG__)와 빌드 시점 값으로 API 주소를 정한다. */
export function resolveApiBaseUrl(runtimeConfig: unknown, buildTimeValue: unknown): string {
  const runtimeValue =
    runtimeConfig && typeof runtimeConfig === 'object' ? (runtimeConfig as AppRuntimeConfig).apiBaseUrl : undefined
  return normalizeBaseUrl(runtimeValue) ?? normalizeBaseUrl(buildTimeValue) ?? DEFAULT_API_BASE_URL
}

/** Google 로그인 시작 주소. Google에 등록한 redirect_uri 때문에 화면과 다른 API 주소일 수 있다 (3-2 문서 1-1 "요청 주소") */
export function resolveOAuth2BaseUrl(runtimeConfig: unknown, buildTimeValue: unknown, apiBaseUrl: string): string {
  const runtimeValue =
    runtimeConfig && typeof runtimeConfig === 'object' ? (runtimeConfig as AppRuntimeConfig).oauth2BaseUrl : undefined
  return (
    normalizeBaseUrl(runtimeValue) ??
    normalizeBaseUrl(buildTimeValue) ??
    (apiBaseUrl === DEFAULT_API_BASE_URL ? DEFAULT_OAUTH2_BASE_URL : apiBaseUrl)
  )
}

export function readRuntimeConfig(): unknown {
  return typeof window === 'undefined' ? undefined : window.__APP_CONFIG__
}
