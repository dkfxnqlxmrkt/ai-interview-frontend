# CLAUDE.md

AI 면접 시스템의 React 프론트엔드 레포지토리. 로그인 → 면접 대기실 → 실시간 STT 면접 → SSE 리포트 알림 → 코칭 리포트 대시보드까지 사용자 화면을 담당한다. 멀티레포 구성·의존 관계·작업 흐름은 워크스페이스 `CLAUDE.md`(`../CLAUDE.md`)를 참고한다.

## 역할

| 화면 | Jira | 내용 |
| --- | --- | --- |
| 로그인·대기실 | AIS-24 (8-2) | Google OAuth 로그인(기존 계정 연결 비밀번호 확인), 가입 이메일 인증(AIS-84), 아이디 찾기·비밀번호 재설정(AIS-85), JWT 저장·갱신, `getUserMedia` 캠·마이크 점검, 직무·경력 선택 후 세션 생성 |
| 실시간 면접 | AIS-25 (8-3) | `Web Speech API` 한국어 STT, 침묵 감지·타이머 자동 제출, 꼬리질문 배지, 카메라·마이크·음성 인식이 끊기면 다시 연결(타이머는 계속 흐름, 텍스트 입력은 관리자 전용) |
| 리포트·이력·계정 설정 | AIS-26 (8-4) | SSE(`REPORT_READY`/`REPORT_FAILED`) 알림, 종합 코칭 리포트 대시보드, 재분석, 과거 면접 이력(`/history`), 계정 설정(`/account`, AIS-90)의 프로필 수정·비밀번호 변경(AIS-85)·회원 탈퇴(AIS-87) |

**API 계약(REST·SSE 요청·응답, 에러 코드, 세션 상태)은 [.claude/references/contracts.md](.claude/references/contracts.md)에 정리한다.** 코드를 쓰기 전에 해당 절을 읽는다. 원본은 Confluence AIS 스페이스(3-2 REST·SSE API, 5-1 화면 설계서)이며, 둘이 다르면 Confluence를 따르고 `/spec-sync`로 요약을 갱신한다. (파일이 아직 없으면 `/spec-sync`로 처음 만든다)

## 기술 스택

- React 19 + TypeScript, **Vite SPA** (Next.js 아님 — v0 Next.js 소스를 AIS-52에서 전환). 배포는 nginx 정적 서빙(AIS-45)
- 라우팅: React Router (`react-router`, `createBrowserRouter`). 라우트 표는 `src/routes.tsx`
- UI: Tailwind CSS v4(`@tailwindcss/vite`), `shadcn/ui`(style `base-nova`, `@base-ui/react` 기반), `lucide-react`, `sonner`(토스트)
- 폰트: Fontsource(`@fontsource/noto-sans-kr`, `@fontsource/jetbrains-mono`), `src/main.tsx`에서 불러온다
- 페이지 제목: React 19 `<title>` 요소를 페이지 컴포넌트에서 렌더링한다 (react-helmet 등 쓰지 않음)
- SSE: `@microsoft/fetch-event-source` (`Authorization` 헤더 필요 — 기본 `EventSource`는 헤더를 못 보냄). 서버는 알림 서비스(`ai-interview-notification`)다. 구독은 `src/api/notifications.ts`, 전역 상태는 `src/notifications/`
- 테스트: Vitest + Testing Library + jsdom
- 포맷·린트: Prettier(`prettier-plugin-tailwindcss`로 클래스 정렬), ESLint(flat config, typescript-eslint, react-hooks, react-refresh)
- 패키지 매니저: **npm** (`package-lock.json`). pnpm·yarn으로 설치하지 않는다

## 검증 명령

공통 플러그인 스킬(`/aic:commit`, `/aic:pr`)과 `contract-reviewer` 서브에이전트는 이 절의 명령을 쓴다. 커밋·PR 전에 lint·포맷 검사·타입 검사·테스트·빌드를 돌린다. 명령이 바뀌면 이 절만 고친다.

```bash
npm install            # 의존성 (lockfile 기준 재현은 npm ci)
npm run dev            # 로컬 실행 http://localhost:5173 (계정 서비스 http://localhost:8080, 면접 backend http://localhost:8083, 알림 서비스 http://localhost:8082)
npm run lint           # ESLint
npm run format:check   # Prettier 검사 (고치기: npm run format)
npm run typecheck      # 타입 검사 (tsc -b)
npm test               # 테스트 (vitest run). 단일: npx vitest run <파일> -t '<이름>'
npm run build          # 프로덕션 빌드 (tsc -b && vite build → dist/)
```

- 출력은 짧게 본다. 실패 재확인은 파일·테스트 이름으로 범위를 좁히고, 긴 출력은 `| tail -30` 등으로 자른다.
- 테스트에서 백엔드는 호출하지 않는다. API는 모킹(MSW 등)하고, `getUserMedia`·`SpeechRecognition`·SSE는 가짜 구현으로 바꾼다.
- 계약 테스트(AIS-31): `npm test`는 backend 계약(JSON Schema) `../ai-interview-backend/src/test/resources/contracts`를 읽는다(`CONTRACTS_DIR`로 덮어쓰기). 폴더가 없으면 테스트가 실패한다. CI는 backend `develop`의 이 폴더만 sparse checkout한다.
  - 모든 목 응답(`HttpResponse.json(...)`)과 SSE 목 data는 `src/test/setup.ts`의 가드가 경로·상태 코드에 맞는 `rest/**` 스키마로 검사한다. 목은 계약 형식(모든 키, null 허용 필드는 `null`)으로 쓰고, 형식이 틀린 응답을 일부러 보낼 때는 계약에 없는 경로(`/api/v1/a`)나 `sendUnchecked`를 쓴다.
  - 계약에 스키마가 늘면 `src/test/contracts.ts` 매핑과 `src/test/contracts.test.tsx`의 목록을 함께 고친다.
- 라우트 테스트는 `createMemoryRouter(routes, { initialEntries })`로 렌더링한다. (`src/routes.test.tsx`)
- dev 서버 포트는 5173 고정(`strictPort`)이다. 이미 쓰고 있으면 실패하므로 띄운 서버는 끝나면 종료한다.

### CI (GitHub Actions)

- `.github/workflows/ci.yml`이 `develop` 대상 PR과 `develop` push마다 위 명령을 돌린다: Node 22, `npm ci` → `lint` → `format:check` → `typecheck` → `test` → `build`. E2E는 돌리지 않는다.
- 체크 이름(브랜치 보호 required status check)은 **`test`** 다. `develop` 브랜치 보호에 필수로 걸려 있어 실패하면 병합할 수 없다. job 이름을 바꾸면 브랜치 보호의 체크 이름도 함께 바꾼다.
- `develop` push에서는 `test` 통과 뒤 `image` job이 `ghcr.io/dkfxnqlxmrkt/ai-interview-frontend`에 `develop-<실행 번호 6자리>-<git sha>`·`develop-<git sha>`·`develop` 태그로 이미지를 올린다(PR에서는 돌지 않는다). 그보다 먼저 같은 태그로 E2E 이미지 `ai-interview-frontend-e2e`를 올린다. 로컬 k3d의 ArgoCD Image Updater가 앱의 번호 태그 중 사전순으로 가장 뒤의 것을 골라 배포하고, E2E Job은 그 태그를 그대로 쓴다.
- 필수 체크 job에는 `paths` 필터를 걸지 않는다(문서만 바뀐 PR에서 체크가 안 돌면 병합이 막힌다).
- 병합 전 `gh pr checks`로 통과를 확인한다. CI에서만 실패하면 로그(`gh run view <id> --log-failed`)로 원인을 찾아 고친다.

### E2E (Playwright, 선택)

실제 서버가 필요해 위 필수 검증 명령에는 넣지 않는다. 면접 흐름(인증·대기실·면접 루프)이나 이력·리포트·알림 화면을 바꾸면 돌리고 결과를 PR 본문에 적는다. 자세한 내용은 [e2e/README.md](e2e/README.md).

```bash
npx playwright install chromium  # 처음 한 번 (sudo 불필요)
npm run test:e2e                 # fake 모드(기본): 시나리오 1·2·4·5·6·7·8·9·10 — 로그인 → 대기실 → 면접 루프(꼬리 질문) → 종료 → 채점·리포트 완료, 이력·토스트·404·로그아웃 SSE 종료, 프로필 조회·수정, 음성 인식 불가·관리자 텍스트 입력, 이어하기·새로고침, 이메일 인증 가입(Mailpit)·Google 연결 비밀번호 확인, 아이디 찾기·비밀번호 재설정·변경(Mailpit), 회원 탈퇴 후 재가입
npm run test:e2e:outage          # outage 모드: 시나리오 1·3(+4의 태그 없는 테스트, 5, 8, 9, 10) — 꼬리 질문 MAIN 대체 → 종료 → 세션 FAILED
npm run test:e2e:real-stt        # 실제 Web Speech API 인식 (Google Chrome·네트워크). 먼저 bash e2e/real-stt/make-answer-wav.sh
```

- 전제: infra(PostgreSQL·Kafka·Mailpit), 계정 서비스 `:8080`, 면접 backend `:8083`, 알림 서비스 `:8082`(모두 local 프로필), AI Worker `:8000`이 떠 있어야 한다. 테스트 계정은 Mailpit(`E2E_MAILPIT_URL`, 기본 `http://localhost:8025`)에서 인증 코드를 읽어 가입한다. frontend dev `:5173`은 떠 있으면 재사용한다. 테스트가 직접 부르는 API도 기본으로 이 주소를 거친다(`E2E_API_BASE_URL`).
- AI Worker는 `E2E_LLM_MODE`(fake 기본·outage·real)에 맞는 LLM 설정으로 띄운다. 시작 점검이 worker `/health/llm`을 확인해 다르면 바로 실패한다. 모드 표는 e2e/README.md "LLM 모드".
- 테스트 계정은 실행마다 UUID loginId(이메일도 고유)로 가입한다. 가짜 STT·미디어 기록기는 `e2e/support/`에 두고 앱 코드에 테스트용 분기를 넣지 않는다.
- 산출물 `playwright-report/`, `test-results/`, `e2e/real-stt/fixtures/`(합성 음성)는 커밋하지 않는다.

## 환경변수

`.env.example`을 `.env.local`로 복사해 쓴다. 타입은 `src/vite-env.d.ts`의 `ImportMetaEnv`에 함께 추가한다.

| 키 | 기본값(로컬) | 설명 |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `http://localhost:5173` | API 주소. Refresh Token 쿠키가 실리도록 화면과 같은 출처로 둔다. dev 서버가 `/api/v1/auth`·`/api/v1/users`·`/api/v1/admin`은 계정 서비스(`ACCOUNT_PROXY_TARGET`, 기본 `http://localhost:8080`)로, `/api/v1/notifications`는 알림 서비스(`NOTIFICATION_PROXY_TARGET`, 기본 `http://localhost:8082`)로, 나머지 `/api`는 면접 backend(`API_PROXY_TARGET`, 기본 `http://localhost:8083`)로 넘긴다 |
| `VITE_OAUTH2_BASE_URL` | `http://localhost:8080` | Google 로그인 시작 주소(Google에 등록한 계정 서비스 주소). 비어 있으면 `VITE_API_BASE_URL`, 그 값이 로컬 기본값(`http://localhost:5173`)이면 `http://localhost:8080` |

- `ACCOUNT_PROXY_TARGET`·`API_PROXY_TARGET`·`NOTIFICATION_PROXY_TARGET`은 `.env.local`이 아니라 셸 환경변수로 준다(예: `ACCOUNT_PROXY_TARGET=http://localhost:8081 API_PROXY_TARGET=http://localhost:8081 NOTIFICATION_PROXY_TARGET=http://localhost:8081 npm run dev`). k3d처럼 Ingress가 경로를 나누는 곳을 볼 때는 셋 다 바꾼다.
- `VITE_*` 변수는 빌드 시 번들에 들어가는 공개값이다. 비밀값을 넣지 않는다.
- 컨테이너(nginx, 포트 8080)는 `VITE_API_BASE_URL`·`VITE_OAUTH2_BASE_URL` 대신 실행 때 `API_BASE_URL`·`OAUTH2_BASE_URL`로 `/config.js`(`window.__APP_CONFIG__`)를 만든다. 우선순위는 런타임 `config.js` → `VITE_API_BASE_URL` → `http://localhost:5173`(`src/lib/runtime-config.ts`). nginx는 `/etc/nginx/proxy.d/*.conf`가 있으면 `server` 블록에서 읽는다(compose의 `/api` 프록시. 규칙은 infra 레포에 둔다). 빌드·실행·nginx 설정은 [docs/docker.md](docs/docker.md).
- Claude는 `.env`를 읽지 않고(권한 규칙으로 차단) 커밋하지 않는다. 차단 대상은 `.claude/settings.json` deny의 `.env`·`.env.local`·`.env.*.local`·`.env.development`·`.env.production`·`.env.test`(이웃 레포 같은 이름 포함)이고, 키 목록 원본인 `.env.example`은 읽을 수 있다. 새 env 파일 이름을 쓰면 deny에도 추가한다.
- 각 서비스 `local` 프로필 기본값과 맞춘다: 프론트 주소 `http://localhost:5173`(CORS 허용 origin), OAuth 로그인 후 리다이렉트 `http://localhost:5173/oauth2/callback`, 계정 서비스 `http://localhost:8080`, 면접 backend `http://localhost:8083`. 포트·경로를 바꾸면 각 서비스의 `CORS_ALLOWED_ORIGINS`와 계정 서비스의 `OAUTH2_REDIRECT_URI`도 바꿔야 한다.

## 프로젝트 구조

```
index.html               # SPA 진입 HTML (메타·파비콘)
src/
  main.tsx               # 라우터 생성, 폰트·전역 CSS 로드
  routes.tsx             # 라우트 표 (/ → /login, /login, /oauth2/callback, /setup, /interview/:sessionId, /report/:sessionId, /history, /account, * → /login)
  root-layout.tsx        # 공통 레이아웃 (AuthProvider, NotificationProvider, 헤더, <Outlet/>, 토스트)
  index.css              # Tailwind·shadcn 테마 변수
  pages/                 # 라우트별 페이지 (<title> + 화면 컴포넌트 조합)
  components/
    ui/                  # shadcn/ui 생성 컴포넌트 (꼭 필요할 때만 수정)
    login/ setup/ interview/ report/ history/ account/   # 화면별 컴포넌트
    site-header.tsx  media-preview.tsx  require-auth.tsx  session-notice.tsx
  api/                   # API 클라이언트(client.ts: 토큰·401 갱신), 타입, 에러, SSE 구독(notifications.ts)
  auth/                  # 토큰 저장소, AuthProvider
  notifications/         # 전역 SSE 알림 상태 (로그인 동안 구독, 벨 배지·토스트, 화면 신호)
  hooks/                 # 미디어·STT·타이머 훅
  lib/                   # utils(cn), 라벨, 점수·날짜 표시, interview-config, 답변 임시 보관(answer-draft.ts)
  test/                  # Vitest 설정(setup.ts), MSW 서버·헬퍼(server.ts, sse.ts), 브라우저 API 가짜 구현
e2e/                     # Playwright E2E (fixtures, support/, 시나리오, real-stt/) — e2e/README.md
public/                  # 파비콘, 정적 이미지, config.js(런타임 설정 자리, dev에서는 빈 값)
Dockerfile .dockerignore # 컨테이너 이미지 (node 빌드 → nginx-unprivileged) — docs/docker.md
Dockerfile.e2e           # Playwright E2E 실행 이미지 (AIS-74) — docs/docker.md
docker/                  # nginx 설정(nginx/default.conf), 시작 때 config.js를 만드는 스크립트
docs/                    # docker.md
```

- 화면(UI) / 통신(`src/api/`) / 디바이스 훅(`src/hooks/`)을 섞지 않는다.
- `@/` 별칭은 `src/`를 가리킨다. (`vite.config.ts`, `tsconfig.app.json`)
- 파일 이름은 kebab-case, 컴포넌트는 named export(`export function XxxPage`)로 쓴다.

## 개발 규칙

### API 계약
- 요청·응답 필드 이름·타입은 contracts.md(3-2 문서) 그대로 쓴다. 타입은 한 곳(API 타입 모듈)에 정의하고 화면에서 재정의하지 않는다.
- 계약이 맞지 않으면 프론트에서 우회하지 않는다. Confluence 3-2 문서와 backend를 먼저 맞춘다. (이웃 레포는 이 세션에서 고치지 않는다 — 공통 플러그인 `aic`의 이웃 레포 수정 차단 훅. 필요한 변경은 결과 보고에 적는다)
- 면접 진행 문항 수는 세션 상세 응답의 `maxQuestions`를 쓴다. 하드코딩하지 않는다.
- `questionType`이 `FOLLOW_UP`이면 `[꼬리 질문]` 배지로 구분한다.
- 면접 화면의 진행 상태(현재 문항, 남은 시간, 문항 수)는 처음 시작·새로고침·이어하기 모두 세션 상세(`getSession`)로만 정한다. 답변 제한 시간은 `answerRemainingSec`를 받은 시점부터 `performance.now()`로 계산하고 `Date.now()`를 쓰지 않는다.
- 제출 전 답변은 `src/lib/answer-draft.ts`로만 `sessionStorage`에 보관한다. 제출 성공·면접 종료·로그아웃 때 지운다.
- 면접 종료(`finish`)는 마지막 답변 제출이 `202`로 끝난 뒤 호출한다. (먼저 처리되면 그 답변은 `409 INVALID_SESSION_STATUS`, 문항은 `SKIPPED`)
- `409`(중복 제출·상태 오류), `503`/`504`(AI Worker 장애)는 사용자에게 재시도 안내를 보여준다. 자동 무한 재시도하지 않는다.

### 인증·SSE
- 토큰 저장·갱신은 API 클라이언트 한 곳(인터셉터)에서만 한다. 화면에서 토큰을 직접 다루지 않는다.
- SSE `401`은 토큰 갱신 후 재연결하고, 재연결 뒤에는 세션 상태를 다시 조회해 놓친 이벤트를 보완한다.
- 읽지 않음 배지는 클라이언트 상태로만 관리한다.

### 브라우저 API
- `getUserMedia`·`SpeechRecognition`은 권한 거부·미지원·장치 없음 상태를 모두 화면에 처리한다. 면접 중 장치나 음성 인식이 끊기면 원인과 [다시 연결]을 보여주고 답변 제한 시간은 멈추지 않는다(일시정지 악용 방지). 텍스트 입력은 `ROLE_ADMIN`만 쓰고, 일반 사용자는 미지원 브라우저면 대기실에서 시작을 막는다.
- 화면을 떠날 때 미디어 트랙·음성 인식·타이머·SSE 연결을 정리한다(cleanup). 정리하지 않으면 카메라 표시등이 켜진 채 남는다.

### 화면 상태
- 모든 데이터 화면은 `Loading`, `Empty`, `Error` 상태를 가진다. (5-1 화면 설계서의 예외 상태)
- 세션 상태 전이(`IN_PROGRESS` → `ANALYZING` → `COMPLETED` / `FAILED`, 내용이 있는 답변 없이 종료하면 `IN_PROGRESS` → `NO_ANSWER`, 시작 후 24시간이 지나면 `ABANDONED`)는 서버 응답 기준으로만 바꾼다.

### 화면 문구
- 화면 문구는 한국어로 쓴다. 코드 식별자·명령어·파일 경로·로그 원문은 그대로 둔다.

### 로그·보안
- 토큰·답변 원문·개인정보를 `console.*`로 남기지 않는다. 디버그 로그는 커밋 전에 지운다.
- 요청마다 `X-Trace-Id`를 붙이면 서버 로그와 연결된다. (계약에 정의된 경우)

## 커밋 규칙

`/aic:commit`이 읽는다. 공통 규칙(Conventional Commits, 한국어 subject, `Refs: AIS-n`)은 [CONTRIBUTING.md](CONTRIBUTING.md)와 워크스페이스 `CLAUDE.md`를 따른다.

- 스테이징 제외: `.env*`(`.env.example` 제외), `node_modules/`, 빌드 산출물(`dist/`, `build/`, `coverage/`, `.next/`)
- 같은 커밋에 둘 것 (따로 두면 중간 커밋이 깨진다)
  - `package.json`과 `package-lock.json`은 항상 같은 커밋
  - 새 의존성은 그것을 처음 쓰는 코드와 같은 커밋
  - API 타입과 그 타입을 쓰는 화면
  - `shadcn/ui` 컴포넌트 추가(`src/components/ui/`)는 그것을 처음 쓰는 화면과 같은 커밋
- scope: 화면·기능 `auth`, `lobby`, `interview`, `report`, `history` / 영역 `api`, `sse`, `stt`, `ui`, `config`, `deps`, `claude`

## PR 확인 사항

`/aic:pr`이 읽는다. 리뷰어 주의 항목은 `.claude/aic.json`의 `reviewFlags`가 변경 파일 경로로 찾는다. 해당 항목은 PR 본문 "주요 변경 사항"에 적는다.

- 리뷰어 주의 항목
  - API 계약: `src/api/` 요청·응답 타입·에러 처리가 contracts.md(3-2 문서)와 일치하는가
  - 인증·SSE: 토큰 저장·갱신, OAuth 리다이렉트, SSE 재연결·상태 재조회
  - 브라우저 API: 카메라·마이크·STT 권한 거부·미지원 처리와 cleanup
  - 라우트: 경로 추가·변경, OAuth 리다이렉트 경로(계정 서비스 `OAUTH2_REDIRECT_URI`와 일치)
  - 설정·의존성: 새 환경변수(`.env.example`·`src/vite-env.d.ts`), 빌드·의존성 파일, `shadcn/ui` 원본 컴포넌트 수정
- API 계약·인증·SSE에 닿는 변경은 PR 전에 `contract-reviewer` 서브에이전트로 검토하고, 지적을 반영한다. 구현은 작업 세션(워커)이 직접 한다.
- 화면 변경이면 브라우저(`npm run dev`)에서 확인한 화면·상태(Loading/Empty/Error, 권한 거부 등)를 본문에 적는다. 확인하지 않았으면 "브라우저 미확인"으로 적는다. 화면 변경이 없으면 "해당 없음"으로 적는다.
- 본문 테스트 항목 형식: `lint·타입 검사·테스트·빌드 통과 (테스트 n passed)`. 돌리지 않았거나 실패한 명령은 그대로 적는다.
- CI 체크 `test`(GitHub Actions)가 통과해야 `develop`에 병합할 수 있다(브랜치 보호 필수 체크). 실패하면 고쳐서 다시 push한다.

## Git 워크플로

Git 규칙(브랜치·커밋·PR)은 [CONTRIBUTING.md](CONTRIBUTING.md)에 있다. 브랜치 생성·커밋·PR·병합 작업을 할 때만 읽는다. 규칙 원본은 Confluence다.

- 작업 사이클(공통 플러그인 `aic`): `/aic:start AIS-n` → 구현 → `/aic:commit` → `/aic:pr` → `/aic:finish`
- 프론트엔드 파일을 수정하면 PostToolUse 훅이 해당 파일에 Prettier·`eslint --fix`를 적용한다. 훅이 남은 린트 오류를 보고하면 그 위치를 고친다.
- 훅이 파일을 다시 쓰므로, 같은 파일을 이어서 수정할 때는 최신 내용을 다시 읽고 수정한다.
- 잠금 파일은 직접 편집하지 않는다. 의존성은 패키지 매니저 명령으로 바꾼다.

## 이슈 관리

- 이 레포의 에픽은 AIS-12(개인 레이블 `frontend`), 하위 작업 AIS-52(8-1 레포 초기 구성·Vite 전환) → AIS-24(8-2 로그인·대기실) → AIS-25(8-3 실시간 면접 루프) → AIS-26(8-4 SSE·리포트 대시보드). 화면 설계는 AIS-32(완료, v0 프로토타입), 컨테이너 이미지는 AIS-45(9-3).

## graphify

`graphify-out/`에 코드 지식 그래프(AST)가 있다. 함수·메서드의 **호출부를 찾을 때** 쓴다. 그 밖의 탐색은 grep·파일 읽기를 그대로 쓴다.

- `graphify callers NAME`: 호출부를 `file:line`으로 보여 준다. 그래프에 없는 호출도 `rg`로 교차 확인해 `graph-miss`로 함께 보여 준다. `ambiguous`가 나오면 `Class.method`나 `FILE:NAME`으로 다시 조회한다.
- 아래 경우에는 결과가 빠질 수 있으니 grep으로 다시 확인한다.
  - 출력에 `rg cross-check skipped`가 있다(`ripgrep`이 설치되지 않음).
  - React 컴포넌트다. JSX 사용처(`<Name`)는 `rg agrees`가 나와도 빠진다.
- 조회하기 전에 그래프가 없거나(새 worktree 등) 코드가 바뀌었으면 `graphify update .`를 실행한다(AST만, API 비용 없음). 코드를 고칠 때마다 돌리지 않는다.
- `graphify-out/`은 커밋하지 않는다(`.gitignore`).
