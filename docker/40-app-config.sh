#!/bin/sh
# 컨테이너 시작 때 API_BASE_URL·OAUTH2_BASE_URL·NOTIFICATION_BASE_URL로 /config.js(window.__APP_CONFIG__)를 만든다 (AIS-45, AIS-86, AIS-96, docs/docker.md).
# nginx-unprivileged의 /docker-entrypoint.sh가 nginx 실행 전에 부른다. 실패하면 컨테이너가 시작하지 않는다.
set -eu

out=/usr/share/nginx/runtime/config.js
json=''

# 이름 값 키: 값이 있으면 검사해 JSON 항목으로 붙인다. 없으면 앱이 다음 순위 값을 쓴다(src/lib/runtime-config.ts)
add() {
  name=$1
  value=$2
  key=$3
  if [ -z "$value" ]; then
    echo "40-app-config.sh: $name 없음, 앱 기본값 사용"
    return 0
  fi
  # 스크립트 주입 방지: http(s) 절대 URL에 쓰는 문자만 허용한다(따옴표·역슬래시·꺾쇠·공백 불가)
  if ! printf '%s' "$value" | grep -Eq '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[A-Za-z0-9._~/%-]*)?$'; then
    echo "40-app-config.sh: $name 형식이 잘못됐다 (http(s)://호스트[:포트][/경로])" >&2
    exit 1
  fi
  json="$json${json:+,}\"$key\":\"$value\""
  echo "40-app-config.sh: $key=$value"
}

add API_BASE_URL "${API_BASE_URL:-}" apiBaseUrl
add OAUTH2_BASE_URL "${OAUTH2_BASE_URL:-}" oauth2BaseUrl
add NOTIFICATION_BASE_URL "${NOTIFICATION_BASE_URL:-}" notificationBaseUrl

printf 'window.__APP_CONFIG__ = {%s}\n' "$json" >"$out"
