/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API 주소. 경로별로 서비스에 나눠 주는 화면 출처. 예: http://localhost:5173 */
  readonly VITE_API_BASE_URL: string
  /** Google 로그인 시작 주소(Google에 등록한 계정 서비스 주소). 비어 있으면 VITE_API_BASE_URL(로컬 기본값이면 http://localhost:8080). 예: http://localhost:8080 */
  readonly VITE_OAUTH2_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** 컨테이너 시작 때 /config.js가 넣는 런타임 설정 (docs/docker.md). dev·테스트에서는 비어 있다 */
interface AppRuntimeConfig {
  /** API 주소. 비어 있으면 VITE_API_BASE_URL을 쓴다 */
  readonly apiBaseUrl?: string
  /** Google 로그인 시작 주소. 비어 있으면 VITE_OAUTH2_BASE_URL → apiBaseUrl(로컬 기본값이면 http://localhost:8080) */
  readonly oauth2BaseUrl?: string
}

interface Window {
  __APP_CONFIG__?: AppRuntimeConfig
}
