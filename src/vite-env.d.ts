/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Core API(Spring Boot) 주소. 예: http://localhost:8080 */
  readonly VITE_API_BASE_URL: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** 컨테이너 시작 때 /config.js가 넣는 런타임 설정 (docs/docker.md). dev·테스트에서는 비어 있다 */
interface AppRuntimeConfig {
  /** Core API 주소. 비어 있으면 VITE_API_BASE_URL을 쓴다 */
  readonly apiBaseUrl?: string
}

interface Window {
  __APP_CONFIG__?: AppRuntimeConfig
}
