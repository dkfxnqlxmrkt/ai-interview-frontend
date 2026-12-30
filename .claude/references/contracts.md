# API 계약 요약 (프론트엔드용)

Confluence AIS 스페이스 설계 문서에서 프론트엔드가 쓰는 부분만 요약한 파일이다. **원본은 Confluence**이며, 둘이 다르면 Confluence를 따르고 `/spec-sync`로 이 파일을 갱신한다. 이 파일을 기준으로 Confluence를 고치지 않는다.

| 문서 | 페이지 ID | 링크 |
| --- | --- | --- |
| 1-1 PRD | 13860867 | [1-1. 요구사항 정의서 (PRD)](https://dkfxnqlxmrkt.atlassian.net/wiki/spaces/AIS/pages/13860867/1-1.+PRD) |
| 2-3 기능별 서비스 간 처리 흐름 | 41746434 | [2-3. 기능별 서비스 간 처리 흐름](https://dkfxnqlxmrkt.atlassian.net/wiki/spaces/AIS/pages/41746434) |
| 3-2 REST·SSE API | 38830092 | [3-2. REST·SSE API 명세](https://dkfxnqlxmrkt.atlassian.net/wiki/spaces/AIS/pages/38830092/3-2.+REST+SSE+API) |
| 5-1 화면 설계서 | 39976964 | [5-1. 화면 구조 및 프로토타입 설계서 (UI/UX)](https://dkfxnqlxmrkt.atlassian.net/wiki/spaces/AIS/pages/39976964/5-1.+UI+UX) |

마지막 동기화: 2026-12-22 (1-1 v6, 2-3 v1, 3-2 v24, 5-1 v10). AIS-86 부분만 3-2 v27 1장·5-1 v11 3-1 기준(나머지 절은 v24·v10 그대로). AIS-87 부분만 3-2 v29 1-9·5-1 v14 3-5 기준. AIS-90 부분(1장, 2장, 3-1, 3-2, 3-5, 3-6)은 2026-12-23 5-1 v16 기준. AIS-93·AIS-94 부분(1-2 토큰 형식, 5장 SSE `id`)은 2026-12-28 3-2 v33 기준

- 3-2 v33 메시지: "AIS-94: 시간 초과 REPORT_FAILED의 SSE id, RS256 예시 토큰 반영"
- 5-1 v16 메시지: "AIS-90: 3-6 제목 위치와 비밀번호 보이기 대상 바로잡기" — 로그인 카드 순서, 비밀번호 보이기·확인, `/account` 분리
- 3-2 v29 메시지: "AIS-87: 회원 탈퇴 API (1-9)"
- 5-1 v14 메시지: "AIS-87: 마이페이지 회원 탈퇴 메뉴·확인창"
- 3-2 v27 메시지: "AIS-86: Refresh Token을 HttpOnly 쿠키로, 화면 주소 /api 라우팅, 재사용 유예"

- 3-2 v24 메시지: "AIS-85: 아이디 찾기, 비밀번호 재설정·변경 API (1-8 신설, 1-3·1-5·1-6 수정)"

- 3-2 v22 메시지: "AIS-84: 가입 이메일 인증과 Google 계정 연결 비밀번호 확인 추가"
- 5-1 v9 메시지: "AIS-84: 회원가입 이메일 인증 코드, Google 계정 연결 비밀번호 확인 화면 추가"

- 3-2 v19 메시지: "AIS-82: 이어하기(maxQuestions·answerRemainingSec), 24시간 경과 상태 ABANDONED 추가"
- 5-1 v8 메시지: "AIS-82: 중단된 면접 이어하기, 서버 기준 답변 시간, 중단됨 표시 추가"
- 3-2 v18 메시지: "AIS-80: 세션 상태 NO_ANSWER(답변 없이 종료) 추가, NO_ANSWER_SUBMITTED 제거"
- 5-1 v5 메시지: "AIS-80: 종료·빈 답변 확인창, 침묵 8초, 답변 없이 종료된 면접 화면"
- 3-2 v15 메시지: "AIS-60: 내 프로필 응답에 oauthConnections 추가"
- 3-2 v14 메시지: "내 프로필 응답 형식(1-5)·X-Trace-Id 요청 헤더 추가 (AIS-24)"
- 3-2 v13 메시지: "AI Worker 오류 응답 형식 추가 (AIS-21)" — 내부 AI API(3-2 문서 3장)라 이 요약에는 넣지 않음
- 1-1 v6 메시지: "AIS-11: 파티션 키 표기를 sessionId로 통일 (3-3 기준)"

### 요구사항 배경 (1-1 PRD)

| ID | 프론트 관련 내용 |
| --- | --- |
| FR-01 | 일반 회원가입·로그인(JWT), Google OAuth 2.0 소셜 로그인 |
| FR-02 | 직무·경력별 세션 생성, 상태(`IN_PROGRESS`/`ANALYZING`/`COMPLETED`/`FAILED`/`NO_ANSWER`/`ABANDONED`)·이력, `getUserMedia` 로컬 화상, `Web Speech API` STT |
| FR-03 | RAG 기반 본질문 + 직전 답변 기반 꼬리 질문 |
| FR-04 | 면접 중에는 피드백을 노출하지 않음(실전 모드), 답변은 비동기 채점 |
| FR-05 | 종료 시 종합 리포트(총점·강약점·문항별 피드백·총평) |
| FR-06 | 리포트 완료 시 웹 실시간 알림(SSE) + 이메일 |
| NFR-01 | 답변 제출 API `p95 < 100ms` (그래서 답변 제출과 다음 질문 요청이 분리됨) |
| 범위 제외 | 오디오·비디오 원본 업로드·스트리밍 없음 (STT 텍스트만 전송), 녹화·PDF 파일 저장 없음 |

---

## 1. 공통

### 1-1. Base URL·인증 헤더

- Base URL: `VITE_API_BASE_URL` (화면과 같은 출처, 로컬 `http://localhost:5173`). 모든 REST 경로는 `/api/v1/...`, OAuth 시작만 `{VITE_OAUTH2_BASE_URL}/oauth2/authorization/google`(로컬 `http://localhost:8080`)
- 받는 서비스: `/api/v1/auth`·`/api/v1/users`·`/api/v1/admin`·OAuth는 계정 서비스, `/api/v1/notifications`는 알림 서비스, 나머지 `/api`는 면접 backend. Ingress·compose nginx·dev 프록시가 경로로 나눈다(2-1 문서 5-5)
- 인증이 필요한 모든 API와 SSE: `Authorization: Bearer {accessToken}`
- 권한: `Public` / `ROLE_USER` / `ROLE_ADMIN` (관리자 API는 프론트 범위 밖)

### 1-2. 토큰 정책 (3-2 문서 1-1)

| 구분 | Access Token | Refresh Token |
| --- | --- | --- |
| 형식 | JWT (RS256, 헤더에 `kid`). 클레임 `sub`(사용자 idx), `role`, `iss=ai-interview` | 256비트 난수 문자열(Base64URL). JWT 아님 |
| 유효 기간 | 30분 | 로그인 상태 유지: 미사용 1일·최대 7일 / 유지 안 함(기본): 미사용 2시간·최대 12시간. 재발급해도 최대 기한은 늘지 않음 |
| 저장 | 프론트 메모리에만 (새로고침하면 `/refresh`로 다시 받음) | HttpOnly 쿠키 `ais_refresh_token`(`SameSite=Strict`, `Path=/api/v1/auth`). JS가 읽지 않고 본문에도 없음 |
| 사용 | `Authorization: Bearer {accessToken}` | 브라우저가 `/api/v1/auth/*` 요청에 쿠키를 자동으로 보냄 |

로그인·재발급·코드 교환·연결 확인 응답 (`200 OK`, 공통). AIS-86부터 본문에 `refreshToken`이 없다:

```json
{
  "accessToken": "eyJhbGciOiJSUzI1NiJ9...",
  "tokenType": "Bearer",
  "expiresIn": 1800
}
// 헤더 (유지 안 함이면 Max-Age 없음 = 세션 쿠키)
Set-Cookie: ais_refresh_token=...; Path=/api/v1/auth; HttpOnly; SameSite=Strict; Max-Age=604800
```

- `expiresIn`: Access Token 유효 시간(초)
- **Rotation:** 재발급할 때마다 Access Token과 Refresh Token 쿠키를 둘 다 새로 받는다(쿠키는 브라우저가 교체).
- **요청 주소:** REST·SSE는 화면과 같은 출처의 `/api/**`로 부른다(쿠키가 실리고 CORS 불필요, 로컬 k3d `http://app.localhost:8081/api/...`). Google 로그인 시작은 Google에 등록한 계정 서비스 주소(`oauth2BaseUrl`, 로컬 k3d `http://localhost:8081`)를 쓴다.
- **재사용 유예:** 교체된 직전 토큰이 10초 안에 다시 오면 재사용으로 보지 않는다(겹침 1회). 탭 간 갱신은 Web Locks로 한 번에 하나씩 한다.
- **재사용 탐지:** 이미 폐기된 Refresh Token으로 재발급을 요청하면 서버가 탈취로 보고 해당 사용자의 Refresh Token을 **모두** 폐기한다 → 다시 로그인해야 함. 따라서 동시에 여러 요청이 401을 받아도 **refresh는 한 번만** 호출하고 나머지는 그 결과를 기다리게 한다(단일 비행 처리).
- 인터셉터 흐름: `401 INVALID_TOKEN` → refresh 1회 → 원 요청 재시도. refresh가 `401`이면 토큰을 지우고 `/login`으로 보낸다. (미사용 만료·최대 기한 경과도 `401 INVALID_TOKEN`)
- **로그인 상태 유지(AIS-86):** 로그인·코드 교환·연결 확인 요청에 `rememberMe`(Boolean, 선택, 생략 시 `false`). 체크하면 `Max-Age` 쿠키(최대 기한까지), 아니면 세션 쿠키(브라우저를 닫으면 사라짐). 쿠키는 브라우저 단위라 모든 탭이 같은 로그인 상태다. 시작할 때 `/refresh`를 한 번 시도하고 `401`이면 로그아웃 상태. 로그아웃·비밀번호 변경·로그인 성공은 `BroadcastChannel`(없으면 `localStorage` 신호 키)로 다른 탭에 알린다. 로그인 성공을 받은 탭은 Access Token을 버리고 `/refresh`(Web Locks)로 다시 받아 `GET /users/me`를 다시 부른다. 다른 계정이면 모든 탭이 그 계정이 된다(5-1 v13 3-1). 이전 버전의 `localStorage` 키 `ai-interview.refreshToken`은 시작할 때 지운다. Google 로그인은 리다이렉트 전에 선택값을 `sessionStorage`에 보관했다가 `/oauth2/token`·`/oauth2/link`에 보낸다.

### 1-3. 공통 에러 응답 (3-2 문서 1-3)

```json
{
  "timestamp": "2026-12-08T10:15:30.123+09:00",
  "status": 400,
  "code": "INVALID_INPUT",
  "message": "요청 값이 올바르지 않습니다.",
  "path": "/api/v1/auth/signup",
  "traceId": "3f9a1c0e7b2d4a61",
  "fieldErrors": [
    { "field": "email", "message": "올바른 형식의 이메일 주소여야 합니다" }
  ]
}
```

| 필드 | 타입 | 비고 |
| --- | --- | --- |
| `timestamp` | string (ISO-8601, 오프셋 포함) | |
| `status` | number | HTTP 상태 |
| `code` | string | 아래 에러 코드 표 |
| `message` | string | 사용자에게 보여줄 수 있는 한국어 문구 |
| `path` | string | |
| `traceId` | string | 응답 헤더 `X-Trace-Id`와 같은 값 |
| `fieldErrors` | `{field: string, message: string}[]` | **`INVALID_INPUT`일 때만** 포함 (그 외에는 없음) |

### 1-4. 에러 코드 표 (3-2 문서 1-3, 2-4)

| HTTP | code | 상황 | 프론트 처리 |
| --- | --- | --- | --- |
| 400 | `INVALID_INPUT` | 입력값 검증 실패 | `fieldErrors`를 필드 옆에 표시 |
| 400 | `INVALID_VERIFICATION_CODE` | 가입 인증 코드 틀림 (2-4) | 코드 입력란 아래 안내 |
| 400 | `VERIFICATION_CODE_EXPIRED` | 코드 10분 지남·요청한 적 없음 | 코드 다시 받기 안내 |
| 400 | `EMAIL_NOT_VERIFIED` | 가입 시 인증 안 됨·인증 후 30분 지남 | 다시 인증 |
| 400 | `EMAIL_MISMATCH` | 탈퇴 확인 이메일이 자기 이메일과 다름 (2-7) | 이메일 입력란 아래 |
| 400 | `INVALID_CURRENT_PASSWORD` | 비밀번호 변경·탈퇴의 현재 비밀번호 틀림 (2-6, 2-7). 로그인 실패 횟수와 같이 셈. 401이 아니라 토큰 갱신을 타지 않는다 | 현재 비밀번호 입력란 아래 |
| 401 | `UNAUTHORIZED` | 토큰 없음 | 로그인으로 |
| 401 | `INVALID_TOKEN` | 만료·위조·폐기 | refresh 후 재시도, 실패 시 로그인으로 |
| 401 | `INVALID_CREDENTIALS` | 아이디·비밀번호 불일치 | 로그인 폼 에러 |
| 401 | `INVALID_AUTHORIZATION_CODE` | OAuth 일회용 코드 만료·재사용 | Google 로그인 다시 시작 안내 |
| 401 | `INVALID_OAUTH2_LINK_TOKEN` | Google 연결 대기 토큰 없음·만료(10분)·사용됨 (2-5) | Google 로그인 다시 시작 안내 |
| 403 | `FORBIDDEN` | 권한 없음 | |
| 404 | `USER_NOT_FOUND`, `NOT_FOUND` | | |
| 404 | `SESSION_NOT_FOUND` | 세션 없음 또는 **다른 사용자 세션** | "면접을 찾을 수 없음" |
| 404 | `QA_LOG_NOT_FOUND` | `qaLogId`가 그 세션 문항이 아님 | |
| 405 | `METHOD_NOT_ALLOWED` | | |
| 409 | `DUPLICATE_LOGIN_ID`, `DUPLICATE_EMAIL`, `DUPLICATE_PHONE_NUMBER` | 회원가입·프로필 중복. 코드 요청의 `DUPLICATE_EMAIL`은 이미 가입된 이메일, Google 연결의 `DUPLICATE_EMAIL`은 그 사이 다른 Google 계정이 연결됨 | 필드 에러로 표시 (코드 요청은 로그인 탭 안내) |
| 409 | `PASSWORD_NOT_SET` | Google로만 가입한 계정의 비밀번호 변경 (2-6) | 안내 (메뉴는 `hasPassword` false면 숨김) |
| 409 | `OAUTH2_EMAIL_NOT_VERIFIED` | Google이 이메일 인증을 확인하지 않아 가입·연결 불가 (`?error=`로 옴) | 로그인 화면 안내 |
| 409 | `INVALID_SESSION_STATUS` | 현재 세션 상태에서 불가 (진행 중 아닌 세션에 답변·다음 질문, `COMPLETED`·`NO_ANSWER`·`ABANDONED` 세션 종료) | 세션 상태 재조회 후 안내 |
| 409 | `ANSWER_ALREADY_SUBMITTED` | 이미 답변한 문항 | 중복 제출로 보고 다음 단계로 진행 |
| 409 | `PREVIOUS_ANSWER_REQUIRED` | 마지막 문항 미답변 상태로 다음 질문 요청 | |
| 409 | `QUESTION_LIMIT_REACHED` | `maxQuestions` 도달 | 종료(`finish`)로 |
| 409 | `REPORT_NOT_READY` | 리포트 미생성 (`IN_PROGRESS`/`ANALYZING`/`FAILED`) 또는 리포트를 만들지 않는 세션 (`NO_ANSWER`/`ABANDONED`) | 분석 대기·실패·답변 없음·중단됨 화면 |
| 423 | `ACCOUNT_LOCKED` | 일반 로그인 5회 연속 실패로 잠김 (30분 후 자동 해제). Google 연결 비밀번호 확인과 실패 횟수를 같이 센다 | 잠금 안내 |
| 429 | `EMAIL_VERIFICATION_TOO_FREQUENT` | 같은 이메일에 60초 안 코드 재요청. 응답 헤더 `Retry-After: <남은 초>` | 받은 코드 입력 안내, 재발송은 `Retry-After`초 뒤 |
| 429 | `VERIFICATION_ATTEMPTS_EXCEEDED` | 코드 하나에 5번째 실패부터 | 코드 다시 받기 안내 |
| 500 | `INTERNAL_ERROR` | | 재시도 안내 |
| 503 | `EMAIL_SEND_FAILED` | 인증 메일 발송 실패 (저장도 취소되어 바로 다시 요청 가능) | 잠시 후 다시 시도 안내 |
| 503 | `AI_WORKER_UNAVAILABLE` | AI Worker 연결 실패·오류 (세션 생성·다음 질문) | 재시도 안내 (자동 무한 재시도 금지) |
| 504 | `AI_WORKER_TIMEOUT` | AI Worker 응답 시간 초과 (15초) | 재시도 안내 (자동 무한 재시도 금지) |

- `503`/`504`일 때 세션·문항은 **저장되지 않는다**. 같은 요청을 다시 보내면 된다.

### 1-5. `X-Trace-Id` (3-2 문서 1-3)

- 요청: 프론트는 요청마다 16자리 hex 값을 생성해 `X-Trace-Id` 헤더로 보낸다. 형식 `^[A-Za-z0-9-]{1,64}$`이 맞으면 서버가 이어받고, 없거나 틀리면 서버가 새로 만든다. (CORS 허용·노출 헤더)
- 응답: 응답 헤더 `X-Trace-Id`와 에러 본문 `traceId`는 같은 값. 에러 화면·토스트에 `traceId`를 보여주면 문의·로그 검색에 쓸 수 있다.

---

## 2. 인증 API (3-2 문서 1장)

| Method & Endpoint | 권한 | 요청 | 응답 |
| --- | --- | --- | --- |
| `POST /api/v1/auth/email-verifications` | Public | `{email}` | `204` 6자리 코드 메일 발송 (2-4) |
| `POST /api/v1/auth/email-verifications/confirm` | Public | `{email, code}` | `204` 인증 완료 (2-4) |
| `POST /api/v1/auth/signup` | Public | `{loginId, password, name, email}` | `201` `{userId}`. 같은 `email`로 인증 후 30분 안이어야 함 |
| `POST /api/v1/auth/login` | Public | `{loginId, password, rememberMe?}` | `200` 토큰 응답 (1-2). 5회 연속 실패 시 `423 ACCOUNT_LOCKED` |
| `POST /api/v1/auth/refresh` | Public | 본문 없음 (쿠키) | `200` 토큰 응답 + 새 쿠키 (Rotation). 쿠키 없음·무효 `401 INVALID_TOKEN` |
| `POST /api/v1/auth/logout` | Public | 본문 없음 (쿠키) | `204` 쿠키 삭제 (쿠키 없음·이미 폐기도 `204`) |
| `GET /oauth2/authorization/google` | Public | 브라우저 이동 (XHR 아님) | 프론트 `/oauth2/callback?code=...` 리다이렉트 |
| `POST /api/v1/auth/oauth2/token` | Public | `{code, rememberMe?}` | `200` 토큰 응답. 코드 1회용 |
| `POST /api/v1/auth/oauth2/link` | Public | `{linkToken, password, rememberMe?}` | `200` 토큰 응답 (2-5) |
| `POST /api/v1/auth/login-id-recovery` | Public | `{email}` | `204` 가입 여부와 관계없이 같음 (2-6) |
| `POST /api/v1/auth/login-id-recovery/confirm` | Public | `{email, code}` | `200` `{loginId: string\|null, oauthProviders: string[]}` (2-6) |
| `POST /api/v1/auth/password-reset` | Public | `{loginId, email}` | `204` 둘이 같은 계정일 때만 메일, 응답은 항상 같음 (2-6) |
| `POST /api/v1/auth/password-reset/confirm` | Public | `{email, code}` | `204` 코드 확인만 (2-6) |
| `POST /api/v1/auth/password-reset/complete` | Public | `{email, code, newPassword}` | `204` 확인한 코드를 다시 보냄 (2-6) |
| `GET /api/v1/users/me` | `ROLE_USER` | | `200` 프로필 (2-2) |
| `PATCH /api/v1/users/me` | `ROLE_USER` | `{name?, phoneNumber?, birthDate?, gender?}` JSON Merge Patch (생략 = 변경 없음, `null` = 삭제) | `200` 프로필 (2-2) |
| `PUT /api/v1/users/me/password` | `ROLE_USER` | `{currentPassword, newPassword}` | `204` (2-6) |

### 2-1. Google 로그인 흐름 (3-2 문서 1-2, 2-3 문서 2-1)

토큰을 URL에 노출하지 않도록 일회용 코드만 리다이렉트로 받는다.

1. 프론트가 `window.location`을 `{VITE_OAUTH2_BASE_URL}/oauth2/authorization/google`로 이동 → Google 로그인·동의
2. Google → 계정 서비스 `/login/oauth2/code/google` 콜백 → 사용자 조회·연결·신규 가입 (프론트 무관)
3. 계정 서비스가 `{OAUTH2_REDIRECT_URI}?code={일회용 코드}`로 리다이렉트. 로컬 `OAUTH2_REDIRECT_URI` = `http://localhost:5173/oauth2/callback`. **코드 유효 60초**
4. 프론트 `/oauth2/callback`에서 `POST /api/v1/auth/oauth2/token {code, rememberMe}` → 토큰 저장 → `/setup`(또는 원래 가려던 화면)
   - 코드는 사용 즉시 삭제 → 같은 코드로 다시 요청하면 `401 INVALID_AUTHORIZATION_CODE`. React StrictMode 개발 모드의 effect 이중 실행으로 **두 번 교환하지 않도록** 막는다.
   - 교환 후 URL에서 `code`를 지운다 (`replace` 이동).
- 비밀번호 확인이 필요한 연결이면 `?code=` 대신 `?linkToken={연결 대기 토큰}` (2-5)
- 실패 시: `{OAUTH2_REDIRECT_URI}?error={에러 코드}` (`OAUTH2_LOGIN_FAILED`, `OAUTH2_EMAIL_NOT_VERIFIED`(신규 가입에도 적용), `DUPLICATE_EMAIL` 등) → 로그인 화면에 에러 안내

### 2-2. 내 프로필 응답 (3-2 문서 1-5)

```json
{
  "userId": 1,
  "name": "홍길동",
  "email": "user@example.com",
  "phoneNumber": "010-1234-5678",
  "birthDate": "1998-03-15",
  "gender": "M",
  "role": "ROLE_USER",
  "createdAt": "2026-12-01T09:00:00",
  "oauthConnections": [{ "provider": "GOOGLE", "connectedAt": "2026-12-12T13:33:10.123456" }],
  "hasPassword": true
}
```

- `phoneNumber`·`birthDate`(`YYYY-MM-DD`)·`gender`(`M` | `F`): nullable (입력하지 않았거나 삭제했으면 `null`)
- `role`: `ROLE_USER` | `ROLE_ADMIN`
- `hasPassword`(필수, 3-2 v24): 비밀번호가 있는지. Google로만 가입한 계정이면 `false` → 계정 설정 비밀번호 변경 메뉴를 숨긴다
- `PATCH` 검증: `name` 1~100자, `phoneNumber` 숫자와 `-` 9~20자, `birthDate` 과거 날짜, `gender` `M`·`F` → 위반 시 `400 INVALID_INPUT`(예: `{"field":"gender","message":"M 또는 F여야 합니다."}`), 전화번호를 바꿀 때 중복이면 `409 DUPLICATE_PHONE_NUMBER`
- `PATCH`는 JSON Merge Patch다(3-2 v17). 바꾸지 않을 항목은 요청에서 빼고, `phoneNumber`·`birthDate`·`gender`에 `null`을 보내면 삭제한다. `name`은 `null`이면 `400 INVALID_INPUT`. 빈 문자열은 검증 위반. `GET`·`PATCH` 응답 형식은 같다.
- `oauthConnections`: 소셜 연동 목록. `provider`는 제공자 이름(`GOOGLE` 등), `connectedAt`은 오프셋 없는 LocalDateTime(소수 초 포함 가능). 연동일 오름차순, 없으면 항상 `[]`(null 아님). 소셜 식별자는 내려주지 않는다. 연동 추가·해제 API 없음(표시만)

### 2-3. 계정 잠금 (3-2 문서 1-4)

- 일반 로그인만 해당. 5번째 실패 응답부터 `423 ACCOUNT_LOCKED`, 잠긴 동안은 비밀번호가 맞아도 `423`
- 30분 후 자동 해제(다음 로그인 시도 때 판단) 또는 관리자 해제
- Google 로그인과 refresh는 잠금 영향 없음. Google 연결 비밀번호 확인(2-5)은 실패 횟수를 같이 센다

### 2-4. 가입 이메일 인증 (3-2 문서 1-6, AIS-84)

1. `POST /auth/email-verifications {email}` → `204`. 다시 요청하면 새 코드로 바뀌고 이전 코드·실패 횟수·인증 완료가 사라진다. 이미 가입된 이메일이면 `409 DUPLICATE_EMAIL`
2. `POST /auth/email-verifications/confirm {email, code}` → `204`
3. `POST /auth/signup` 같은 `email`. 검사 순서 `DUPLICATE_LOGIN_ID` → `DUPLICATE_EMAIL` → `EMAIL_NOT_VERIFIED`

| 항목 | 값 |
| --- | --- |
| 코드 | 숫자 6자리 `^[0-9]{6}$` (아니면 `400 INVALID_INPUT`) |
| 유효 시간 | 발송 후 10분 → `400 VERIFICATION_CODE_EXPIRED` |
| 입력 실패 | 틀리면 `400 INVALID_VERIFICATION_CODE`, 5번째 실패부터 `429 VERIFICATION_ATTEMPTS_EXCEEDED`(새 코드 필요) |
| 재발송 간격 | 같은 이메일 60초 → `429 EMAIL_VERIFICATION_TOO_FREQUENT` + 헤더 `Retry-After: <남은 초>`(1 이상 정수, 올림. CORS 노출 헤더). 오류 본문은 공통 형식 그대로. 동시 요청은 한 번만 발송하고 나머지는 429 |
| 가입 유효 시간 | 인증 후 30분 → `400 EMAIL_NOT_VERIFIED` |
| 발송 실패 | `503 EMAIL_SEND_FAILED`, 바로 다시 요청 가능 |

### 2-5. Google 계정 연결 확인 (3-2 문서 1-7, AIS-84)

- 같은 Google 계정이 연결된 사용자가 없고 같은 이메일의 사용자가 있을 때: Gmail·회사용(`hd`) 계정은 바로 연결(`?code=`), 그 밖은 `?linkToken=`(256비트 Base64URL, 유효 10분, 쿼리에 이메일·아이디 없음)
- 프론트는 비밀번호 확인 화면에서 `POST /auth/oauth2/link {linkToken, password, rememberMe}` → `200` 토큰 응답. 연결한 뒤에는 다시 묻지 않음
- `401 INVALID_OAUTH2_LINK_TOKEN`(Google 로그인 다시), `401 INVALID_CREDENTIALS`(토큰은 남아 재입력 가능), `423 ACCOUNT_LOCKED`, `409 DUPLICATE_EMAIL`(그 사이 다른 Google 계정이 연결됨)


### 2-6. 아이디 찾기·비밀번호 재설정·변경 (3-2 문서 1-8, AIS-85)

- 코드 규칙(6자리, 10분, 5회, 재발송 60초 + `Retry-After`)과 오류 코드는 가입 인증(2-4)과 같다. 용도(가입·아이디 찾기·재설정)별로 따로 센다. 없는 이메일·불일치로 확인하면 `INVALID_VERIFICATION_CODE`
- 코드 요청은 가입 여부·일치 여부와 관계없이 같은 응답(429 포함). 메일은 응답 뒤 비동기로 가고 `503 EMAIL_SEND_FAILED`는 오지 않는다 → 화면은 "가입된 이메일이면(아이디와 이메일이 맞으면) 코드를 보냈습니다", 메일이 안 오면 60초 뒤 다시 받기
- 아이디 찾기 확인 응답의 `loginId`가 `null`이면 Google 전용 계정(`oauthProviders: ["GOOGLE"]`) → "Google로 로그인하세요". 코드는 1회용
- 재설정 `complete`는 확인한 코드를 다시 보낸다. 확인 안 했거나 확인 후 30분 지나면 `400 VERIFICATION_CODE_EXPIRED`. `newPassword` 8~64자(위반 `400 INVALID_INPUT`). 성공하면 모든 Refresh Token 폐기, 로그인 잠금 해제
- 비밀번호 변경: `400 INVALID_CURRENT_PASSWORD`, `423 ACCOUNT_LOCKED`(5회), `409 PASSWORD_NOT_SET`. 성공하면 현재 기기 포함 모든 Refresh Token 폐기 → 저장 토큰을 지우고 로그인 화면으로. Access Token은 만료까지 유효
- 메일 제목(E2E): `[AI 면접] 아이디 찾기 인증 코드`, `[AI 면접] 비밀번호 재설정 인증 코드`, 가입은 `[AI 면접] 가입 인증 코드`

### 2-7. 회원 탈퇴 (3-2 문서 1-9, AIS-87)

- `POST /api/v1/users/me/withdrawal`(`ROLE_USER`) → `204` 본문 없음, Refresh Token 쿠키 삭제. 유예 없이 계정·면접·답변·리포트·토큰·Google 연동을 모두 지우고 되돌릴 수 없다. 같은 이메일·아이디로 바로 다시 가입할 수 있다
- 본문: `hasPassword`가 `true`면 `{currentPassword}`, `false`면 `{email}`(자기 이메일, 대소문자까지 같아야 함). 맞는 항목이 없거나 비면 `400 INVALID_INPUT`(`fieldErrors` 없음)
- `400 INVALID_CURRENT_PASSWORD`, `423 ACCOUNT_LOCKED`(로그인 실패와 합쳐 5회), `400 EMAIL_MISMATCH`, `401`, `404 USER_NOT_FOUND`(이미 탈퇴)
- 서버가 열린 SSE를 닫는다. 재연결하지 않고 바로 토큰을 지워 로그아웃 상태로 돌리고 다른 탭에 로그아웃을 알린다(쿠키는 응답이 지우므로 `/auth/logout`은 부르지 않는다)

---

## 3. 면접 세션 API (3-2 문서 2장)

| Method & Endpoint | 요청 | 응답 |
| --- | --- | --- |
| `POST /api/v1/interviews/sessions` | `{occupation, experience}` | `201` 세션 생성 응답, `Location: /api/v1/interviews/sessions/{sessionId}` |
| `POST /api/v1/interviews/sessions/{sessionId}/answers` | `{qaLogId, answerText, answerTimeSec}` | `202` **본문 없음** |
| `POST /api/v1/interviews/sessions/{sessionId}/questions/next` | 본문 없음 | `200` 질문 객체 |
| `POST /api/v1/interviews/sessions/{sessionId}/finish` | 본문 없음 | `202` `{sessionId, status: "ANALYZING"}`. 내용이 있는 답변이 없으면 `status: "NO_ANSWER"` |
| `GET /api/v1/interviews/sessions/{sessionId}` | | `200` 세션 상세 |

모두 `ROLE_USER`.

### 3-1. 입력 값 (3-2 문서 2-1)

| 필드 | 값 |
| --- | --- |
| `occupation` | AI Hub 직군 코드. `BM`(경영사무), `SM`(영업판매), `PS`(공공서비스), `RND`(건설제조·연구개발), `ICT`(정보통신), `ARD`(예술디자인), `MM`(생산정비). 그 외 `400 INVALID_INPUT` |
| `experience` | `NEW`(신입), `EXPERIENCED`(경력) |
| `answerText` | string, 0~5,000자. **빈 문자열 허용**(무응답, 분석 대상) |
| `answerTimeSec` | number(정수), 0~120 |

### 3-2. 응답 형식 (3-2 문서 2-2)

세션 생성 (`201`):

```json
{
  "sessionId": 1024,
  "status": "IN_PROGRESS",
  "occupation": "ICT",
  "experience": "EXPERIENCED",
  "maxQuestions": 5,
  "question": {
    "qaLogId": 5011,
    "step": 1,
    "questionType": "MAIN",
    "questionText": "대용량 트래픽을 처리했던 경험을 말씀해 주세요."
  }
}
```

다음 질문 (`200`): 위 `question` 객체와 같은 형식

```json
{ "qaLogId": 5012, "step": 2, "questionType": "FOLLOW_UP", "questionText": "그때 병목의 원인은 무엇이었나요?" }
```

| 필드 | 타입 | 비고 |
| --- | --- | --- |
| `qaLogId` | number | 답변 제출 시 그대로 보냄 |
| `step` | number | 1부터 |
| `questionType` | `"MAIN" \| "FOLLOW_UP"` | `FOLLOW_UP`이면 `[꼬리 질문]` 배지 |
| `questionText` | string | |
| `maxQuestions` | number | 설정값(기본 5). **하드코딩 금지** |

면접 종료 (`202`):

```json
{ "sessionId": 1024, "status": "ANALYZING" }
```

내용이 있는 답변이 하나도 없으면 `{ "sessionId": 1024, "status": "NO_ANSWER" }`

세션 상세 (`200`):

```json
{
  "sessionId": 1024,
  "occupation": "ICT",
  "experience": "EXPERIENCED",
  "status": "IN_PROGRESS",
  "maxQuestions": 5,
  "answerRemainingSec": 47,
  "createdAt": "2026-12-03T11:20:00",
  "finishedAt": null,
  "completedAt": null,
  "qaLogs": [
    {
      "qaLogId": 5011,
      "step": 1,
      "questionType": "MAIN",
      "questionText": "...",
      "answerText": null,
      "answerTimeSec": 0,
      "analysisStatus": "PENDING",
      "score": null,
      "aiFeedback": null
    }
  ]
}
```

- 시각 필드(`createdAt`, `finishedAt`, `completedAt`)는 오프셋 없는 `LocalDateTime` 문자열. `finishedAt`·`completedAt`은 nullable
- `maxQuestions`: 세션당 최대 문항 수. 모든 상태에서 정수
- `answerRemainingSec`: number | null. 현재 문항(마지막 문항이며 `answerText`가 `null`)의 남은 답변 시간(초, 0 이상의 정수, 끝났으면 `0`). `IN_PROGRESS`가 아니거나 마지막 문항에 이미 답변했으면 `null`
- 미답변 문항이면 `answerText`는 `null`, `answerTimeSec`는 `0`
- `analysisStatus`: 문항 분석 상태 (`PENDING`/`ANALYZING`/`COMPLETED`/`SKIPPED` 등, 2-3 문서 2-5 기준)
- `score`·`aiFeedback`: 세션이 `COMPLETED` 되기 전에는 항상 `null` (실전 모드)

### 3-3. 면접 진행 규칙 (3-2 문서 2-1)

- **문항 수:** 최대 `maxQuestions`(상한일 뿐). 답변이 없어도 언제든 종료 가능
- **꼬리 질문:** 본질문 하나에 꼬리 최대 1개(연속 1회). 기본값 5에서 본질문 최소 3개
- **다음 질문 검사 순서:** `IN_PROGRESS` 아님 → `409 INVALID_SESSION_STATUS` / 최대 문항 도달 → `409 QUESTION_LIMIT_REACHED` / 마지막 문항 미답변 → `409 PREVIOUS_ANSWER_REQUIRED`
- **답변:** 세션에 없는 `qaLogId` → `404 QA_LOG_NOT_FOUND`, 이미 답변 → `409 ANSWER_ALREADY_SUBMITTED`, 진행 중 아님 → `409 INVALID_SESSION_STATUS`
- **종료:** 미답변 문항은 `SKIPPED`(분석 제외). 내용이 있는 답변이 하나라도 있으면 `ANALYZING`(빈 답변은 무응답으로 분석 대상). 하나도 없으면(빈 문자열·공백만 제출, 제출 0개 포함) `NO_ANSWER`로 끝나고 리포트·알림이 없다
- **답변 시간:** 문항당 90초를 서버가 문항을 저장한 시각부터 센다. 새로고침하거나 나가 있는 동안에도 흐른다. 시간이 지난 답변도 서버는 받는다
- **이어하기·중단:** 시작 후 24시간까지 이어할 수 있다. 그때까지 종료하지 않은 `IN_PROGRESS`는 `ABANDONED`로 응답한다(서버가 조회 시점에 계산). 답변·다음 질문·종료는 `409 INVALID_SESSION_STATUS`, 리포트 없음
- **소유권:** 다른 사용자 세션은 `404 SESSION_NOT_FOUND`
- **AI Worker 장애:** 세션 생성·다음 질문에서 `503 AI_WORKER_UNAVAILABLE` / `504 AI_WORKER_TIMEOUT`, 이때 저장 안 됨

### 3-4. 상태 전이

세션 (`status`):

```text
IN_PROGRESS ──finish──▶ ANALYZING ──리포트 생성──▶ COMPLETED
                           │  ▲
     AI Worker DLQ /       │  │ finish 재호출(재분석)
     10분 분석 타임아웃    ▼  │
                         FAILED ──리포트가 늦게 성공──▶ COMPLETED

IN_PROGRESS ──finish(내용이 있는 답변 없음)──▶ NO_ANSWER (최종)
IN_PROGRESS ──시작 후 24시간 경과──▶ ABANDONED (최종)
```

- `ANALYZING`에서 `finish` 재호출: `finishedAt`부터 1분(`app.interview.reanalysis-interval`)이 지났을 때만 재발행 (그 전에는 `202`지만 재발행 안 함)
- `FAILED`에서 `finish` 재호출 → `ANALYZING` (재분석)
- `COMPLETED`·`NO_ANSWER`·`ABANDONED`에서 `finish` → `409 INVALID_SESSION_STATUS`
- 화면 상태는 **서버 응답 기준으로만** 바꾼다.

문항 (`analysisStatus`): 답변 전 → 답변 저장 후 채점 `ANALYZING` → `COMPLETED`. 종료 시 미답변 문항은 `SKIPPED`.

---

## 4. 리포트·이력 API (3-2 문서 2-2)

| Method & Endpoint | 요청 | 응답 |
| --- | --- | --- |
| `GET /api/v1/interviews/sessions` | `?page=0&size=20` (page 0부터, size 1~100), 생성일 내림차순 | `200` 페이징 목록 |
| `GET /api/v1/interviews/sessions/{sessionId}/report` | | `200` 리포트. 없으면 `409 REPORT_NOT_READY` |

세션 목록 (`200`):

```json
{
  "content": [
    {
      "sessionId": 1024,
      "occupation": "ICT",
      "experience": "EXPERIENCED",
      "status": "COMPLETED",
      "totalScore": 87.5,
      "questionCount": 5,
      "createdAt": "2026-12-03T11:20:00",
      "completedAt": "2026-12-03T11:40:08"
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 1,
  "totalPages": 1
}
```

- `totalScore`: number | null (리포트 없으면 `null`)
- `questionCount`: 출제 문항 수 (`SKIPPED` 포함)
- `completedAt`: nullable
- 범위 밖이거나 숫자가 아닌 `page`·`size` → `400 INVALID_INPUT`

종합 리포트 (`200`):

```json
{
  "reportId": 305,
  "sessionId": 1024,
  "totalScore": 87.5,
  "categoryScores": {
    "expertise": 90.0,
    "logic": 85.0,
    "communication": 88.0,
    "attitude": 87.0
  },
  "overallFeedback": "...",
  "strengths": ["..."],
  "weaknesses": ["..."],
  "createdAt": "2026-12-03T11:40:08",
  "items": [
    {
      "step": 1,
      "questionType": "MAIN",
      "questionText": "...",
      "answerText": "...",
      "analysisStatus": "COMPLETED",
      "score": 88.0,
      "aiFeedback": "...",
      "idealAnswerSummary": "..."
    }
  ]
}
```

- `categoryScores`: 4개 범주, 각 0~100. `expertise` 직무 전문성, `logic` 논리성, `communication` 전달력, `attitude` 태도·인성
- `totalScore`: 0~100
- `idealAnswerSummary`: string | null (모범 답안 요약, 없으면 `null`)
- `SKIPPED` 문항도 `items`에 포함, `score`·`aiFeedback`은 `null`

---

## 5. SSE (3-2 문서 2-3)

| 항목 | 규격 |
| --- | --- |
| 엔드포인트 | `GET /api/v1/notifications/subscribe` (`ROLE_USER`), `text/event-stream` |
| 인증 | `Authorization: Bearer {accessToken}` 헤더. 기본 `EventSource`는 헤더를 못 보내므로 `@microsoft/fetch-event-source` 사용. 토큰을 쿼리 파라미터로 보내지 않음 |
| 연결 유지 | 연결 직후 `CONNECTED`, 25초마다 하트비트(주석 라인), 30분 타임아웃 → 끊기면 클라이언트가 재연결 |
| 토큰 만료 | 연결 중 Access Token이 만료돼도 연결은 유지. 재연결 때 `401`이면 토큰 갱신 후 재연결 |
| 다중 연결 | 여러 탭 연결 가능, 이벤트는 그 사용자의 모든 연결로 전송 |
| 유실 대응 | `Last-Event-ID` 재전송 없음. **재연결 후 세션 상세 API로 상태 재확인** |
| 읽지 않음 배지 | 클라이언트에서만 관리 |

이벤트:

| event | data | 비고 |
| --- | --- | --- |
| `CONNECTED` | `{}` | 연결 직후 1회 |
| `REPORT_READY` | `{"sessionId": 1024, "reportId": 305, "totalScore": 87.5}` | 리포트 생성 완료 |
| `REPORT_FAILED` | `{"sessionId": 1024}` | 분석 실패 (DLQ 또는 10분 분석 타임아웃) |

- SSE `id`는 원본 Kafka `eventId` (분석 타임아웃 `REPORT_FAILED`도 `report.generated`의 `eventId`). 프론트는 중복 표시 방지용으로만 쓸 수 있다.
- 구독은 로그인 후 전역(공통 레이아웃)에서 한다. 로그아웃·언마운트 시 연결을 닫는다.

---

## 6. 화면별 데이터 요구사항과 예외 상태 (5-1 문서)

| 경로 | 화면 | 사용 API |
| --- | --- | --- |
| `/login` | 로그인 / 회원가입 | `GET /oauth2/authorization/google`, `POST /auth/login`, `/signup`, `/refresh`, `/email-verifications`, `/email-verifications/confirm` |
| `/oauth2/callback` | OAuth 코드 교환(화면 없음), `?linkToken=`이면 Google 계정 연결 비밀번호 확인 | `POST /auth/oauth2/token`, `POST /auth/oauth2/link` (3-2 문서 1-2·1-7) |
| `/setup` | 면접 설정·장비 점검 | `POST /interviews/sessions` |
| `/interview/:sessionId` | 실시간 모의 면접 | `GET .../sessions/{id}`, `.../answers`, `.../questions/next`, `.../finish` |
| `/report/:sessionId` | 분석 대기·코칭 리포트 | `GET .../sessions/{id}`, `GET .../report`, SSE |
| `/history` | 내 면접 이력 | `GET /interviews/sessions` |
| `/account` | 계정 설정 | `GET`/`PATCH /users/me`, `PUT /users/me/password`, `POST /users/me/withdrawal` |

### 공통 레이아웃 (5-1 문서 2장)
- 헤더: 로고, `새 면접 시작(/setup)`, `내 면접 이력(/history)`, 알림 벨(읽지 않음 배지), 사용자 메뉴(`계정 설정(/account)`, 로그아웃 → `POST /auth/logout`)
- 전역 SSE: `REPORT_READY`/`REPORT_FAILED` 수신 시 우측 하단 토스트 + 벨 배지, 클릭하면 `/report/:sessionId`

### `/login` (5-1 문서 3-1)
- 로그인 탭 순서(AIS-90): 아이디 → 비밀번호 → **로그인 상태 유지**(같은 줄 오른쪽에 아이디 찾기 · 비밀번호 찾기) → **로그인** → "또는" → **Google로 계속하기**. 회원가입 탭은 체크박스를 **가입하기** 바로 위에 둔다. lg 미만에서는 카드를 소개 문구보다 먼저 보여 준다
- 비밀번호 입력란(AIS-90): 로그인·가입·재설정·변경에 보이기·숨기기 버튼(기본 숨김). 가입은 비밀번호 확인이 다르면 입력란 아래에 안내하고 **가입하기**를 끈다. 확인 값은 서버로 보내지 않는다
- 로그인 성공 시 토큰 저장, 만료 시 refresh 자동 갱신
- 예외: `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED`(423), 회원가입 `INVALID_INPUT` `fieldErrors`·`DUPLICATE_*`, OAuth `?error=` 리다이렉트, `INVALID_AUTHORIZATION_CODE`
- 회원가입 이메일 인증(AIS-84): **인증 코드 받기** → 코드 입력란·남은 유효 시간(10분) → **확인**. 인증을 마쳐야 **가입하기**가 켜지고, 인증 후 이메일을 바꾸면 다시 인증. 재발송은 60초 동안 끄고 남은 초 표시. 틀린 코드는 입력란 아래, 만료·5회 실패는 다시 받기, `DUPLICATE_EMAIL`은 로그인 탭 안내, `EMAIL_SEND_FAILED`는 잠시 후 재시도, `EMAIL_NOT_VERIFIED`는 다시 인증
- Google 계정 연결(AIS-84, `/oauth2/callback?linkToken=`): "이미 이 이메일로 가입한 계정이 있습니다. 기존 계정의 비밀번호를 입력하면 Google 계정을 연결합니다" → 성공하면 로그인. `INVALID_CREDENTIALS`는 같은 화면 재입력, `ACCOUNT_LOCKED` 잠금 안내, `INVALID_OAUTH2_LINK_TOKEN`은 Google 로그인 다시. 취소하면 로그인 화면
- 아이디 찾기·비밀번호 찾기(AIS-85): 로그인 상태 유지와 같은 줄 오른쪽 링크. 코드 입력·남은 시간·재발송·코드 오류 안내는 가입과 같음. 아이디 찾기는 아이디 표시 + 로그인·비밀번호 찾기 버튼(Google 전용이면 Google로 계속하기). 비밀번호 찾기는 아이디·이메일 → 코드 → 새 비밀번호·확인 → *"비밀번호를 바꿨습니다. 다른 기기에서도 로그아웃됩니다"* 후 로그인 탭

### `/setup` (5-1 문서 3-2)
- 입력: 희망 직무 `occupation`(직군 코드 7개), 경력 `experience` 토글(`NEW` 신입 / `EXPERIENCED` 경력). 버튼에는 한글만 표시
- 미디어 점검: `getUserMedia` 웹캠 미리보기 + 실시간 마이크 입력 레벨 미터
- 예외: 카메라·마이크 권한 거부 → 브라우저 권한 허용 가이드 경고 배너 + **면접 시작하기** 비활성화. (CLAUDE.md 규칙: 미지원·장치 없음도 처리)
- `Web Speech API` 미지원 브라우저: 시작 버튼 비활성화 + 최신 Chrome 안내. `ROLE_ADMIN`은 이 이유만으로는 막지 않음
- 시작: `POST /interviews/sessions` → `/interview/:sessionId`로 이동(면접 화면이 세션 상세를 다시 조회). `503`/`504`는 재시도 안내
- 화면을 떠날 때 미디어 트랙 정리

### `/interview/:sessionId` (5-1 문서 3-3)
- 실전 모드: 점수·AI 피드백 일절 노출 금지
- `Q1 ~ Q{maxQuestions}` 진행 배지, 문항별 **90초** 타이머(임박 시 빨간색). 최대 문항 전에도 종료 가능
- 진입·새로고침·이어하기: 항상 세션 상세로 현재 문항과 남은 시간(`answerRemainingSec`)을 정하고 카메라·마이크를 다시 요청
  - 남은 시간 0: 보관한 답변(없으면 빈 답변)을 바로 제출하고 다음 질문으로
  - 마지막 문항에 이미 답변: 다음 질문 요청. 최대 문항까지 답변했으면 종료하고 리포트로
  - 인식한 답변은 문항별로 `sessionStorage`에 보관해 새로고침 뒤 이어 붙이고 제출에 성공하면 지움
  - 진행 중이 아니면 상태에 맞는 안내(중단됨·이미 종료됨)
- 질문 카드: `questionType === "FOLLOW_UP"`이면 `[꼬리 질문]` 배지
- 답변 `202` 후 다음 질문 요청 중 *"다음 질문 생성 중"* 로딩
- STT: `Web Speech API` 한국어 실시간 자막, 마지막 발화 뒤 **8초 무음**이면 자동 제출. 마지막 3초는 카운트다운(취소 버튼). 아직 말하지 않았으면 동작하지 않음
- 면접 종료: 확인창에서 확인한 경우에만 종료. 취소하면 그대로 이어짐
- 답변 없이 제출 버튼: *"답변 없이 넘어갈까요?"* 확인. 제한 시간 만료 자동 제출은 묻지 않음
- 두 확인창이 떠 있는 동안 제한 시간은 계속 흐르고 무음 자동 제출만 멈춤
- 카메라·마이크가 꺼지거나 음성 인식 불가: 권한 거부·장치 분리·음성 인식 반복 오류면 상단 경고 배너에 원인 + **다시 연결**. 답변 제한 시간은 멈추지 않음(일시정지 악용 방지). 다시 연결하면 카메라 미리보기·마이크 레벨·음성 인식 중 끊긴 것이 돌아오고 인식한 답변은 유지. 음성 인식이 막힌 동안 무음 자동 제출만 멈추고 답변 제출·면접 종료는 가능. 카메라만 꺼졌으면 음성 인식은 끊기지 않음. 미지원 브라우저의 일반 사용자에게는 최신 Chrome 안내
- 텍스트 직접 입력: `ROLE_ADMIN`에게만 음성/텍스트 전환 표시(테스트 용도). 관리자는 음성 인식 불가 시 텍스트로 자동 전환되고 타이머는 계속 흐름. 화면에서만 제한하고 서버는 구분하지 않음

### `/report/:sessionId` (5-1 문서 3-4)
- `ANALYZING`: SSE 연결 상태 안내 + 로딩, 수동 상태 새로고침(`GET .../sessions/{id}`)
- `COMPLETED`: 종합 점수(100점 만점), 범주 4개 점수, AI 총평, 강점·개선 영역 카드 / 하단 문항별 내 답변·AI 피드백·모범 답안 핵심 포인트 아코디언
- `FAILED`: 실패 안내 + **다시 분석하기**(`POST .../finish` 재호출 → `ANALYZING`) + 목록 이동. 분석이 10분 넘게 안 끝나도 `FAILED`
- `NO_ANSWER`: *"답변이 없어 종료됨"* 안내 + 새 면접 시작·목록 이동. 다시 분석하기 없음
- `ABANDONED`: 24시간 안에 끝내지 않아 이어할 수 없고 리포트도 없다는 안내 + 새 면접 시작·목록 이동. 다시 분석하기 없음

### `/history` (5-1 문서 3-5)
- 응시 이력 행: 응시일(`createdAt`), 직무, 경력, 상태 배지(6종, `NO_ANSWER`는 "답변이 없어 종료됨", `ABANDONED`는 "중단됨"), 종합 점수(`totalScore`, null이면 `-`). 클릭 시 `/report/:sessionId`. `IN_PROGRESS`는 *"시작 후 24시간 안에 이어할 수 있어요"* 안내 + `/interview/:sessionId`로 이동
- Empty: 안내 문구 + `첫 모의 면접 시작하기(/setup)` CTA

### `/account` (5-1 문서 3-6, AIS-90)
- 로그인 필요. 헤더 사용자 메뉴의 **계정 설정**으로 들어온다
- 내 프로필: 이름·이메일·소셜 연동 정보 조회·수정 (`GET`/`PATCH /users/me`)
- 비밀번호 변경(AIS-85): 현재·새·새 확인 → `PUT /users/me/password`. `INVALID_CURRENT_PASSWORD`는 입력란 아래, `ACCOUNT_LOCKED` 잠금 안내. 성공하면 안내 후 토큰 삭제·로그인 화면. `hasPassword` false면 메뉴 없음
- 회원 탈퇴(AIS-87): 확인창에 삭제되는 내용·되돌릴 수 없음 안내 + 본인 확인(현재 비밀번호 또는 이메일) → `POST /users/me/withdrawal`. `INVALID_CURRENT_PASSWORD`·`EMAIL_MISMATCH`는 입력란 아래, `ACCOUNT_LOCKED` 잠금 안내, `USER_NOT_FOUND`는 로그아웃 처리. 성공하면 안내 후 로그인 화면

---

## 7. 프론트 타이밍 규칙 (2-3 문서 2장·4장)

1. **세션 생성 → 이동:** `201` 응답의 `sessionId`로 `/interview/:sessionId`에 진입하고, 진행 상태는 세션 상세로 정한다 (2-3 문서 2-2, 5-1 문서 3-3)
2. **답변 → 다음 질문:** 답변 `202`를 받은 뒤에 `questions/next`를 호출한다. 먼저 호출하면 `409 PREVIOUS_ANSWER_REQUIRED` (2-3 문서 2-4)
3. **마지막 답변 → 종료:** Core API가 답변과 `finish`를 세션 행 잠금으로 직렬화한다. 마지막 답변 요청이 끝나기 전에 `finish`가 먼저 처리되면 그 답변은 `409 INVALID_SESSION_STATUS`, 문항은 `SKIPPED`. **반드시 답변 `202` 후 `finish`** (2-3 문서 4장)
4. **종료 시점:** `step === maxQuestions`의 답변 `202` 후, 또는 사용자가 종료를 확인했을 때(답변이 없어도 가능). 종료 `202` 후 `/report/:sessionId`로 이동 (2-3 문서 2-5)
5. **리포트 조회:** `REPORT_READY` 수신 또는 상세 조회에서 `COMPLETED` 확인 후 `GET .../report` (2-3 문서 2-5)
6. **SSE 재연결:** 재연결 후 보고 있던 세션 상세를 다시 조회해 놓친 이벤트 보완 (2-3 문서 2-7)
7. **재분석:** `FAILED` 화면에서 `finish` 재호출 → `ANALYZING` 화면으로 (2-3 문서 2-6)
8. **재시도:** `409`·`503`·`504`는 사용자에게 재시도 안내. 자동 무한 재시도하지 않는다 (CLAUDE.md)

---

## 문서 간 불일치 (2026-12-11 확인)

| # | 내용 | 영향 |
| --- | --- | --- |
| 1 | 5-1은 `/interview/:sessionId`, `/report/:sessionId`인데 `src/routes.tsx`·CLAUDE.md는 `/interview`, `/report` | AIS-24 (세션 생성 후 이동 경로) |
| 2 | `/oauth2/callback` 라우트가 3-2 문서 1-2에는 있고 5-1 IA 표에는 없음 | AIS-24에서 라우트 추가 |
| 3 | ~~`GET /users/me` 응답에 소셜 연동 정보가 없음~~ → 3-2 v15에서 `oauthConnections` 추가로 해소 | AIS-60 |
| 4 | 5-1 화면 표에 `POST /auth/logout` 누락 (헤더에 로그아웃 메뉴는 있음) | 사소 |
