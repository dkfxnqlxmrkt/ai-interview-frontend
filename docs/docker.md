# 컨테이너 이미지 빌드·실행

`Dockerfile`(레포 루트)로 React(Vite) SPA 이미지를 만든다(AIS-45). k3s 배포(AIS-27)와 CI 이미지 빌드(`develop` 이미지 AIS-73, 운영 이미지 AIS-29)가 이 `Dockerfile`을 쓴다.

## 구성

| 단계 | 내용 |
| --- | --- |
| `build` | `node:22-alpine`. `package.json`·`package-lock.json`만 먼저 복사해 `npm ci`(의존성 레이어 캐시) → 소스 복사 → `npm run build`(`tsc -b && vite build`) |
| `runtime` | `nginxinc/nginx-unprivileged:1.29-alpine`. `dist/`를 `/usr/share/nginx/html`에 두고 비루트 `nginx`(uid 101)로 실행, **포트 8080** |

| 파일 | 역할 |
| --- | --- |
| `docker/nginx/default.conf` | SPA 경로 대체, 캐시 헤더, gzip, `/healthz`, 추가 설정(`/etc/nginx/proxy.d/*.conf`) 읽기 |
| `docker/40-app-config.sh` | 시작 때 `API_BASE_URL` 등으로 `/config.js`를 만든다. 이미지의 `/docker-entrypoint.sh`가 nginx 실행 전에 부른다 |
| `.dockerignore` | `.env*`·`node_modules`·`dist`·`.git`·`.idea`·`.claude`·E2E 산출물(`playwright-report`·`test-results`·`e2e/real-stt/fixtures`)은 빌드 컨텍스트에 들어가지 않는다 |

- 이미지 빌드에서는 테스트를 돌리지 않는다. 테스트는 검증 명령(`npm test`)에서 돌린다.
- 이미지에 `HEALTHCHECK`는 없다. k8s는 매니페스트 probe로 `GET /healthz`(200 `ok`)를 부른다.

## 런타임 설정 (API 주소)

이미지 하나를 환경마다 재사용하려고 API 주소를 빌드가 아니라 **컨테이너 시작 때** 넣는다.

1. `docker/40-app-config.sh`가 `API_BASE_URL`·`OAUTH2_BASE_URL`을 검사해 `/usr/share/nginx/runtime/config.js`에 `window.__APP_CONFIG__ = {"apiBaseUrl":"...","oauth2BaseUrl":"..."}`를 쓴다. 없는 값은 넣지 않는다(둘 다 없으면 `{}`).
2. `index.html`이 `<script src="/config.js">`를 앱 번들보다 먼저 읽는다.
3. 앱(`src/lib/runtime-config.ts`)은 API 주소(계정·면접 API와 알림 SSE가 함께 쓴다)를 **런타임 `config.js` → 빌드 시점 `VITE_API_BASE_URL` → `http://localhost:5173`**, Google 로그인 시작 주소를 **런타임 `oauth2BaseUrl` → `VITE_OAUTH2_BASE_URL` → API 주소(로컬 기본값 `http://localhost:5173`이면 `http://localhost:8080`)** 순서로 쓴다.

- 주입 안전성: 시작 스크립트는 `http(s)://호스트[:포트][/경로]` 형식(영문·숫자·`.-_~/%`)만 받는다. 따옴표·역슬래시·꺾쇠·공백이 들어가면 컨테이너가 시작하지 않는다(종료 코드 1). 앱도 http(s) 절대 URL이 아니거나 인증 정보·쿼리·해시가 있으면 무시하고 다음 값으로 넘어간다.
- dev(`npm run dev`)·vitest에서는 `public/config.js`(빈 `{}`)를 쓰므로 지금처럼 `.env.local`의 `VITE_API_BASE_URL`이 적용된다.
- `config.js`는 웹 루트가 아니라 `/usr/share/nginx/runtime/`(uid 101 쓰기 가능)에 만든다. k8s에서 `readOnlyRootFilesystem: true`를 쓰면 이 경로와 `/tmp`(nginx pid·임시 파일)에 `emptyDir`를 붙여야 한다.

## nginx

| 경로 | 동작 | `Cache-Control` |
| --- | --- | --- |
| `/assets/*` (해시 붙은 산출물) | 파일만. 없으면 404 | `public, max-age=31536000, immutable` |
| `/config.js` | 런타임 설정 | `no-cache` |
| 그 밖 (`/`, `/login`, `/history`, `/report/:id` …) | `try_files $uri $uri/ /index.html` | `no-cache` |
| `/healthz` | 200 `ok` (로그 없음) | |

- gzip: `text/css`·`application/javascript`·`application/json`·`image/svg+xml`·`text/plain`(+`text/html`), 1KB 이상. brotli는 기본 이미지에 `ngx_brotli` 모듈이 없어 쓰지 않는다(모듈을 직접 빌드해야 한다). 필요하면 Ingress나 빌드 시 `.br` 사전 압축으로 검토한다.
- `absolute_redirect off`: `-p 5173:8080`처럼 포트를 바꿔 띄워도 리다이렉트에 컨테이너 포트(8080)가 섞이지 않는다.

### 추가 설정 (`/etc/nginx/proxy.d/*.conf`)

`server` 블록이 `/etc/nginx/proxy.d/*.conf`를 읽는다(AIS-98). 이미지에는 이 폴더도 프록시 규칙도 없고, 파일이 없으면 위 표대로만 동작한다.

- 쓰는 곳은 infra compose다. Ingress가 없어 화면 컨테이너가 `/api/v1/auth`·`/api/v1/users`·`/api/v1/admin`은 계정 서비스로, `/api/v1/notifications`는 알림 서비스로, 나머지 `/api`는 면접 backend로 넘긴다. 그래야 화면과 API의 출처가 같아 Refresh Token 쿠키가 오간다(AIS-86). 규칙 파일은 infra 레포에 두고 읽기 전용으로 붙인다.
- k3d·운영은 Ingress가 경로를 나누므로 붙이지 않는다.
- 파일에는 `server` 블록 안에 올 수 있는 지시문(`location` 등)만 쓴다. 문법이 틀리면 nginx가 시작하지 않는다.
- 파일 없이 `API_BASE_URL`을 화면 주소로 두면 `/api` 요청도 SPA 경로 대체에 걸려 API가 동작하지 않는다.

## 빌드·실행

```bash
docker build -t ai-interview-frontend:local .
# 빌드 시점 기본값을 넣으려면(선택): --build-arg VITE_API_BASE_URL=https://api.example.com

# 호스트에서 띄운 계정 서비스(8080)·면접 backend(8083)·알림 서비스(8082)로 넘기는 규칙 예시. 파일이 없으면 Docker가 같은 이름의 폴더를 만들어 nginx가 시작하지 않는다
cat > proxy.conf <<'EOF'
location ~ ^/api/v1/(auth|users|admin)(/|$) {
    proxy_pass http://host.docker.internal:8080;
}
location /api/v1/notifications {
    proxy_pass http://host.docker.internal:8082;
    proxy_http_version 1.1;
    proxy_buffering off;      # SSE를 모으지 않고 바로 보낸다
    proxy_read_timeout 1h;
}
location /api {
    proxy_pass http://host.docker.internal:8083;
}
EOF

# Ingress 뒤에 띄울 때는 --add-host·-v 줄을 빼고 주소를 Ingress에 맞춘다
docker run --rm -p 5173:8080 \
  --add-host host.docker.internal:host-gateway \
  -e API_BASE_URL=http://localhost:5173 -e OAUTH2_BASE_URL=http://localhost:8080 \
  -v "$PWD/proxy.conf:/etc/nginx/proxy.d/proxy.conf:ro" \
  ai-interview-frontend:local

curl localhost:5173/healthz     # ok
curl localhost:5173/config.js   # window.__APP_CONFIG__ = {"apiBaseUrl":"http://localhost:5173","oauth2BaseUrl":"http://localhost:8080"}
```

| 키 | 필수 | 기본값 | 설명 |
| --- | --- | --- | --- |
| `API_BASE_URL` | | (없음 → 빌드 시점 값 → `http://localhost:5173`) | API 주소. 알림 SSE도 이 주소로 연결한다. 브라우저가 직접 부르므로 브라우저에서 닿는 주소를 쓴다. Refresh Token 쿠키가 실리도록 화면과 같은 출처(Ingress `/api` 또는 위 "추가 설정"의 프록시)로 둔다(AIS-86) |
| `OAUTH2_BASE_URL` | | (없음 → 빌드 시점 값 → `API_BASE_URL`, 로컬 기본값이면 `http://localhost:8080`) | Google 로그인 시작 주소. Google에 등록한 redirect_uri 때문에 계정 서비스 주소를 쓴다(compose `http://localhost:8080`, 로컬 k3d `http://localhost:8081`) |

- 로컬 서비스(`local` 프로필)의 CORS 허용 origin과 계정 서비스의 OAuth 리다이렉트가 `http://localhost:5173` 기준이라, 로컬 서비스와 붙여 쓸 때는 호스트 5173 포트로 띄운다(`npm run dev`와 동시에 쓸 수 없다).
- 이 컨테이너를 5173에 띄운 채 `npm run test:e2e`를 돌리면 Playwright가 dev 서버 대신 컨테이너를 재사용한다.

## infra docker compose로 실행

`ai-interview-infra`의 `docker-compose.yml`(AIS-55)에 이 이미지를 쓰는 `frontend` 서비스가 `web` 프로필로 들어 있다. 계정 서비스·면접 backend·알림 서비스·worker까지 컨테이너로 한 번에 띄울 때 쓴다. 서비스 구성의 원본은 infra `docker-compose.yml`·`CLAUDE.md`다.

```bash
# ai-interview-infra 레포 루트에서
docker compose --profile app --profile web up -d --build   # postgres·kafka + 계정 서비스·backend·알림 서비스·worker + frontend
docker compose --profile web up -d --build                 # 같은 결과 (계정 서비스·backend·알림 서비스·worker는 web 프로필에도 들어 있다)
docker compose --profile app --profile web ps              # 상태 (healthy 확인)
docker compose --profile app --profile web stop frontend   # frontend만 중지 (dev 서버로 돌아갈 때)
```

| 항목 | 값 |
| --- | --- |
| 빌드 컨텍스트 | `../ai-interview-frontend`(이 레포 루트의 `Dockerfile`) → 이미지 `ai-interview-frontend:local`, 컨테이너 `ai-interview-frontend` |
| 포트 | 호스트 `5173` → 컨테이너 `8080` (각 서비스의 CORS 허용 origin과 계정 서비스의 OAuth 리다이렉트가 `http://localhost:5173` 기준) |
| `API_BASE_URL` | `http://localhost:5173`. 화면과 같은 출처로 부르고 nginx가 넘긴다. 브라우저가 부르는 주소라 compose 네트워크 이름(`backend`)이 아니라 호스트 기준 주소다 |
| `OAUTH2_BASE_URL` | `http://localhost:8080`. Google에 등록한 계정 서비스 주소 |
| 프록시 규칙 | infra가 파일을 `/etc/nginx/proxy.d/`에 읽기 전용으로 붙인다. `/api/v1/auth`·`/api/v1/users`·`/api/v1/admin` → 계정 서비스, `/api/v1/notifications` → 알림 서비스, 나머지 `/api` → 면접 backend (위 "추가 설정") |
| 의존 | `account`와 `backend`가 healthy가 된 뒤 시작한다 |
| healthcheck | `wget`으로 `http://127.0.0.1:8080/healthz` |

- **Vite dev 서버(`npm run dev`)와 5173을 동시에 쓸 수 없다.** 평소 개발은 dev 서버를 쓰고, 컨테이너를 띄웠다면 `stop frontend` 후 dev 서버를 띄운다. 반대로 dev 서버가 떠 있으면 frontend 컨테이너가 포트를 잡지 못해 시작하지 않는다.
- 이 레포 소스를 바꾼 뒤 컨테이너에 반영하려면 `--build`로 다시 띄운다(이미지에 빌드 결과가 들어간다).
- 비밀값(`DB_PASSWORD`, `JWT_PRIVATE_KEY`, `GOOGLE_CLIENT_*` 등)은 각 서비스가 infra `.env`에서 읽는다. frontend 컨테이너는 비밀값을 쓰지 않는다.

### E2E를 컨테이너 대상으로 돌리기

`playwright.config.ts`의 `webServer`는 `reuseExistingServer: true`라, 5173에 떠 있는 frontend 컨테이너를 dev 서버 대신 그대로 쓴다.

- worker LLM 모드를 `E2E_LLM_MODE`에 맞춘다. compose의 worker는 `LLM_PROVIDER`를 셸 변수 → infra `.env` → `ollama` 순서로 정하므로, 기본 fake 모드는 `LLM_PROVIDER=fake docker compose --profile web up -d --build`로 띄운다. 시작 점검(`e2e/global-setup.ts`)이 worker `/health/llm`을 확인해 다르면 바로 실패한다.
- outage 모드는 `LLM_PROVIDER=ollama OLLAMA_BASE_URL=http://127.0.0.1:1 docker compose --profile web up -d --build`로 띄우고 `npm run test:e2e:outage`를 돌린다. compose의 worker는 `OLLAMA_BASE_URL`을 셸 변수 → infra `.env` → `http://host.docker.internal:11434` 순서로 정한다. `127.0.0.1:1`은 컨테이너 자기 자신이라 항상 연결이 거부된다.
- 컨테이너에는 테스트 대상 소스가 빌드 시점에 들어가므로, 바꾼 코드를 E2E로 확인하려면 먼저 `--build`로 이미지를 다시 만든다.

## E2E 이미지

`Dockerfile.e2e`로 Playwright E2E 실행 이미지를 만든다(AIS-74). 로컬 k3d에서 배포 후 E2E Job이 쓴다. 앱 이미지와는 따로다.

```bash
docker build -f Dockerfile.e2e -t ai-interview-frontend-e2e:local .
```

실행 방법은 [e2e/README.md](../e2e/README.md) "컨테이너로 실행".

- `node:22-bookworm-slim`에 Playwright 패키지, Chromium headless shell, `e2e/`, `src/lib/`만 넣는다. 앱 의존성과 Vite는 없다.
- Playwright 버전은 `package-lock.json`에서, 브라우저 버전은 설치된 Playwright에서 정해진다. `Dockerfile.e2e`에는 버전을 적지 않는다.
- 시스템 라이브러리는 headless shell이 쓰는 것만 직접 적었다. Playwright를 올려 필요한 라이브러리가 늘면 빌드 중 브라우저 실행 확인에서 실패하므로 목록에 추가한다.
- `e2e/`가 `src/lib/` 밖의 앱 코드나 새 npm 패키지를 import하면 `Dockerfile.e2e`에도 추가한다.
- 테스트 코드만 바뀌면 위쪽 작은 레이어만 다시 받는다.

## CI 이미지와 로컬 k3d 자동 배포

`develop`에 병합하면 사람 손 없이 로컬 k3d까지 배포된다(AIS-73). 운영 이미지·배포는 AIS-29에서 다룬다.

1. `develop` push → `.github/workflows/ci.yml`의 `test` job이 통과하면 `image` job이 linux/amd64 이미지를 만든다. PR에서는 `image` job이 돌지 않는다.
2. GHCR에 E2E 이미지 `ghcr.io/dkfxnqlxmrkt/ai-interview-frontend-e2e`, 앱 이미지 `ghcr.io/dkfxnqlxmrkt/ai-interview-frontend` 순서로 올린다. 앱 태그가 보이면 같은 태그의 E2E 이미지가 이미 있어야 하므로 순서를 바꾸지 않는다. 태그는 둘 다 3개다.

   | 태그 | 용도 |
   | --- | --- |
   | `develop` | 최신 `develop`. 직접 받아 볼 때 쓴다(자동 배포는 보지 않는다) |
   | `develop-<git sha>` | 커밋 추적용(전체 sha) |
   | `develop-<실행 번호 6자리>-<git sha>` | 자동 배포가 이 태그를 본다(AIS-91). 예: `develop-000123-3b0be2e4…`. 실행 번호는 `github.run_number`를 0으로 채운 값이라 사전순으로 가장 큰 태그가 최신이다. 앱과 E2E가 같은 문자열을 쓰므로 앱 태그로 짝이 맞는 E2E 이미지를 찾는다 |

3. 로컬 k3d의 ArgoCD Image Updater가 앱 이미지의 번호 태그 중 사전순으로 가장 뒤의 것을 골라 배포한다. E2E Job은 그 태그를 복사해 쓰며, E2E 이미지는 따로 추적하지 않는다. 같은 CI 실행을 다시 돌리면 같은 번호 태그를 덮어쓰므로 새로 배포되지 않는다. 이미지의 `org.opencontainers.image.revision` 라벨(커밋 sha)은 배포된 커밋을 확인할 때 쓴다.

- 공개 패키지라 로그인 없이 받을 수 있다: `docker pull ghcr.io/dkfxnqlxmrkt/ai-interview-frontend:develop`
- API 주소는 이미지에 없다. 배포하는 쪽이 `API_BASE_URL`로 넣는다(위 "런타임 설정").
- 클러스터 설치, 배포 확인, 되돌리기, 병합 전 시험 절차는 `ai-interview-gitops`의 `docs/deploy.md`를 본다.

## 측정값 (2026-12-12, Docker 29.10)

| 항목 | 값 |
| --- | --- |
| 이미지 크기 | 풀린 크기 111MB(정적 파일 15.2MB, 대부분 Fontsource 폰트), 내려받는 크기(`CONTENT SIZE`) 36.6MB, `docker save \| gzip` 36.5MB |
| 빌드 시간 | 약 17초(베이스 이미지 받은 뒤, `npm ci` 레이어 포함) |
| E2E | 컨테이너를 `-p 5173:8080`으로 띄우고 `npm run test:e2e`(fake 모드) 8 passed |
