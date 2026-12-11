// 런타임 설정 자리. dev·빌드 결과물에서는 비어 있어 VITE_API_BASE_URL을 쓴다.
// 컨테이너는 시작할 때 API_BASE_URL 환경변수로 이 파일을 새로 쓴다 (docker/40-app-config.sh, docs/docker.md).
window.__APP_CONFIG__ = {}
