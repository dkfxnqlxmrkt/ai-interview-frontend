/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Core API(Spring Boot) 주소. 예: http://localhost:8080 */
  readonly VITE_API_BASE_URL: string
  /** Google 로그인 시작 주소(Google에 등록한 API 주소). 비어 있으면 VITE_API_BASE_URL. 예: http://localhost:8080 */
  readonly VITE_OAUTH2_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** 컨테이너 시작 때 /config.js가 넣는 런타임 설정 (docs/docker.md). dev·테스트에서는 비어 있다 */
interface AppRuntimeConfig {
  /** Core API 주소. 비어 있으면 VITE_API_BASE_URL을 쓴다 */
  readonly apiBaseUrl?: string
  /** Google 로그인 시작 주소. 비어 있으면 VITE_OAUTH2_BASE_URL → apiBaseUrl */
  readonly oauth2BaseUrl?: string
  /** 알림 서비스 주소. 비어 있으면 apiBaseUrl과 같은 주소 */
  readonly notificationBaseUrl?: string
}

interface Window {
  __APP_CONFIG__?: AppRuntimeConfig
}
