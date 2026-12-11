#!/bin/sh
# 컨테이너 시작 때 API_BASE_URL로 /config.js(window.__APP_CONFIG__)를 만든다 (AIS-45, docs/docker.md).
# nginx-unprivileged의 /docker-entrypoint.sh가 nginx 실행 전에 부른다. 실패하면 컨테이너가 시작하지 않는다.
set -eu

out=/usr/share/nginx/runtime/config.js
value=${API_BASE_URL:-}

if [ -z "$value" ]; then
  # 런타임 값 없음: 앱이 빌드 시점 VITE_API_BASE_URL → http://localhost:8080 순서로 쓴다
  printf 'window.__APP_CONFIG__ = {}\n' >"$out"
  echo "40-app-config.sh: API_BASE_URL 없음, 빌드 시점 값 사용"
  exit 0
fi

# 스크립트 주입 방지: http(s) 절대 URL에 쓰는 문자만 허용한다(따옴표·역슬래시·꺾쇠·공백 불가)
if ! printf '%s' "$value" | grep -Eq '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[A-Za-z0-9._~/%-]*)?$'; then
  echo "40-app-config.sh: API_BASE_URL 형식이 잘못됐다 (http(s)://호스트[:포트][/경로])" >&2
  exit 1
fi

printf 'window.__APP_CONFIG__ = {"apiBaseUrl":"%s"}\n' "$value" >"$out"
echo "40-app-config.sh: apiBaseUrl=$value"
