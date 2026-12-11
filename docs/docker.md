# 컨테이너 이미지 빌드·실행

`Dockerfile`(레포 루트)로 React(Vite) SPA 이미지를 만든다(AIS-45). k3s 배포(AIS-27)·CI 이미지 빌드(AIS-29)가 이 이미지를 쓴다.

## 구성

| 단계 | 내용 |
| --- | --- |
| `build` | `node:22-alpine`. `package.json`·`package-lock.json`만 먼저 복사해 `npm ci`(의존성 레이어 캐시) → 소스 복사 → `npm run build`(`tsc -b && vite build`) |
| `runtime` | `nginxinc/nginx-unprivileged:1.29-alpine`. `dist/`를 `/usr/share/nginx/html`에 두고 비루트 `nginx`(uid 101)로 실행, **포트 8080** |

| 파일 | 역할 |
| --- | --- |
| `docker/nginx/default.conf` | SPA 경로 대체, 캐시 헤더, gzip, `/healthz` |
| `docker/40-app-config.sh` | 시작 때 `API_BASE_URL`로 `/config.js`를 만든다. 이미지의 `/docker-entrypoint.sh`가 nginx 실행 전에 부른다 |
| `.dockerignore` | `.env*`·`node_modules`·`dist`·`.git`·`.idea`·`.claude`·E2E 산출물(`playwright-report`·`test-results`·`e2e/real-stt/fixtures`)은 빌드 컨텍스트에 들어가지 않는다 |

- 이미지 빌드에서는 테스트를 돌리지 않는다. 테스트는 검증 명령(`npm test`)에서 돌린다.
- 이미지에 `HEALTHCHECK`는 없다. k8s는 매니페스트 probe로 `GET /healthz`(200 `ok`)를 부른다.

## 런타임 설정 (API 주소)

이미지 하나를 환경마다 재사용하려고 API 주소를 빌드가 아니라 **컨테이너 시작 때** 넣는다.

1. `docker/40-app-config.sh`가 `API_BASE_URL`을 검사해 `/usr/share/nginx/runtime/config.js`에 `window.__APP_CONFIG__ = {"apiBaseUrl":"..."}`를 쓴다. 값이 없으면 `{}`를 쓴다.
2. `index.html`이 `<script src="/config.js">`를 앱 번들보다 먼저 읽는다.
3. 앱(`src/lib/runtime-config.ts`)은 **런타임 `config.js` → 빌드 시점 `VITE_API_BASE_URL` → `http://localhost:8080`** 순서로 쓴다.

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

## 빌드·실행

```bash
docker build -t ai-interview-frontend:local .
# 빌드 시점 기본값을 넣으려면(선택): --build-arg VITE_API_BASE_URL=https://api.example.com

docker run --rm -p 5173:8080 -e API_BASE_URL=http://localhost:8080 ai-interview-frontend:local

curl localhost:5173/healthz     # ok
curl localhost:5173/config.js   # window.__APP_CONFIG__ = {"apiBaseUrl":"http://localhost:8080"}
```

| 키 | 필수 | 기본값 | 설명 |
| --- | --- | --- | --- |
| `API_BASE_URL` | | (없음 → 빌드 시점 값 → `http://localhost:8080`) | Core API 주소. 브라우저가 직접 부르므로 브라우저에서 닿는 주소를 쓴다 |

- 로컬 backend(`local` 프로필)의 CORS 허용 origin·OAuth 리다이렉트가 `http://localhost:5173` 기준이라, 로컬에서 backend와 붙여 쓸 때는 호스트 5173 포트로 띄운다(`npm run dev`와 동시에 쓸 수 없다).
- 이 컨테이너를 5173에 띄운 채 `npm run test:e2e`를 돌리면 Playwright가 dev 서버 대신 컨테이너를 재사용한다.

## 측정값 (2026-12-12, Docker 29.10)

| 항목 | 값 |
| --- | --- |
| 이미지 크기 | 풀린 크기 111MB(정적 파일 15.2MB, 대부분 Fontsource 폰트), 내려받는 크기(`CONTENT SIZE`) 36.6MB, `docker save \| gzip` 36.5MB |
| 빌드 시간 | 약 17초(베이스 이미지 받은 뒤, `npm ci` 레이어 포함) |
| E2E | 컨테이너를 `-p 5173:8080`으로 띄우고 `npm run test:e2e`(fake 모드) 8 passed |
