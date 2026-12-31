# E2E 테스트 (Playwright)

실제 계정 서비스·면접 backend·알림 서비스·AI Worker와 함께 브라우저에서 핵심 화면 흐름을 검증한다. 단위 테스트(Vitest, `src/**/*.test.ts(x)`)와 분리되어 있다.

## 실행 전제

| 구성 | 주소 | 기동 |
| --- | --- | --- |
| infra (PostgreSQL·Kafka) | `localhost:5432`, `localhost:9092` | `ai-interview-infra`의 docker compose |
| 계정 서비스 (local 프로필) | `http://localhost:8080` | `ai-interview-account` README. 가입·로그인·프로필·인증 메일 |
| 면접 backend (local 프로필) | `http://localhost:8083` | `ai-interview-backend` README (예: `./gradlew bootRun`) |
| 알림 서비스 (local 프로필) | `http://localhost:8082` | `ai-interview-notification`에서 `./gradlew bootRun --args='--spring.profiles.active=local'`. 화면 알림(SSE)을 보낸다. 없으면 알림을 기다리는 시나리오 2·3·4가 실패한다 |
| AI Worker | `http://localhost:8000` | LLM 모드에 맞춰 띄운다 (아래 "LLM 모드") |
| frontend dev | `http://localhost:5173` | 이미 떠 있으면 재사용, 없으면 Playwright가 `npm run dev`로 띄운다 |

- 처음 한 번: `npx playwright install chromium` (sudo 불필요, `~/.cache/ms-playwright`)
- real-stt는 설치된 Google Chrome(`channel: 'chrome'`)을 쓴다.
- 주소를 바꾸려면 `E2E_BASE_URL`(frontend), `E2E_API_BASE_URL`(테스트가 직접 부르는 API), `E2E_WORKER_BASE_URL`(AI Worker), `E2E_MAILPIT_URL`(Mailpit) 환경변수.
- `E2E_API_BASE_URL` 하나로 계정과 면접 API를 모두 부른다. 그래서 경로를 나눠 주는 주소여야 한다: 기본값은 화면 출처 `http://localhost:5173`(dev 프록시·compose nginx), k3d는 Ingress 주소.
- 테스트 계정은 가입 절차 그대로 만든다(AIS-84): 인증 코드 요청 → Mailpit에서 코드 읽기(`support/mailpit.ts`, 제목으로 메일을 고르고 본문 `인증 코드: 123456`) → 확인 → 가입. 계정 서비스가 메일을 보내는 Mailpit이 떠 있어야 한다. 기본값은 infra compose `http://localhost:8025`, k3d E2E Job은 `http://mailpit.app.svc:8025`, 호스트에서 k3d를 볼 때는 `http://mail.localhost:8081`. 같은 이메일 재요청은 60초 제한이라 계정마다 새 이메일을 쓴다.

### k3d 대상 실행

gitops `local-fake`·`local-outage` 오버레이를 배포한 k3d를 대상으로 돌릴 때는 주소를 아래처럼 준다(AIS-72). 배포 절차는 [ai-interview-gitops/docs/deploy.md](../../ai-interview-gitops/docs/deploy.md).

```bash
kubectl -n app port-forward svc/worker 18000:8000   # worker는 Ingress에 없다. 다른 터미널에서 띄워 둔다
E2E_BASE_URL=http://app.localhost:8081 E2E_API_BASE_URL=http://localhost:8081 E2E_WORKER_BASE_URL=http://127.0.0.1:18000 E2E_MAILPIT_URL=http://mail.localhost:8081 npm run test:e2e
```

- outage 모드는 gitops `k8s/overlays/local-outage`를 적용한 상태에서 같은 환경변수로 `npm run test:e2e:outage`를 돌린다.
- 프론트 주소는 localhost 계열(`*.localhost`)이어야 한다. 아니면 http에서 `getUserMedia`가 막혀 시나리오 1~3이 실패한다.

### 컨테이너로 실행

E2E 이미지(`Dockerfile.e2e`, 빌드는 [docs/docker.md](../docs/docker.md) "E2E 이미지")는 위 명령 대신 쓸 수 있다. 기본 명령은 `npm run test:e2e`이고 주소와 모드는 같은 환경변수로 준다. 테스트가 실패하거나 주소가 틀리면 종료 코드가 0이 아니다. 이미지에 Vite가 없어 dev 서버는 뜨지 않는다.

```bash
kubectl -n app port-forward svc/worker 18000:8000   # 다른 터미널
docker run --rm --network host \
  --add-host app.localhost:127.0.0.1 \
  -e E2E_BASE_URL=http://app.localhost:8081 -e E2E_API_BASE_URL=http://localhost:8081 \
  -e E2E_WORKER_BASE_URL=http://127.0.0.1:18000 -e E2E_MAILPIT_URL=http://mail.localhost:8081 \
  --add-host mail.localhost:127.0.0.1 \
  ghcr.io/dkfxnqlxmrkt/ai-interview-frontend-e2e:develop
```

- uid 1000(`node`)으로 실행한다. 결과는 `/app/playwright-report`, `/app/test-results`에, 브라우저 프로필·캐시 같은 임시 파일은 `/tmp`에 쓴다.
- 읽기 전용 루트 파일시스템에서는 Playwright가 `/app/test-results`를 지우지 못해 실패한다. `/tmp`만 쓰기 가능하게 하고 결과도 그쪽으로 돌린다: 환경변수 `PLAYWRIGHT_HTML_OUTPUT_DIR=/tmp/playwright-report`, 명령 `npm run test:e2e -- --output /tmp/test-results`.

## LLM 모드

AI Worker의 LLM 설정에 따라 E2E를 나눈다(AIS-59). 로컬 CPU Ollama는 꼬리 질문 제한(11초)·리포트 예산(480초)을 넘기므로, 시간 제한을 늘리지 않고 흐름은 fake로, 실패 경로는 outage로 검증한다. worker 쪽 설명은 [ai-interview-worker/docs/e2e-llm-modes.md](../../ai-interview-worker/docs/e2e-llm-modes.md).

| 모드 (`E2E_LLM_MODE`) | worker 환경변수 | `/health/llm` 기대값 | 명령 | 시나리오 |
| --- | --- | --- | --- | --- |
| `fake` (기본) | `LLM_PROVIDER=fake` | `{"llmProvider":"fake","reachable":true}` | `npm run test:e2e` | 1, 2(`@fake`), 4(전체), 5, 6(`@fake`), 7(`@fake`) |
| `outage` | `LLM_PROVIDER=ollama OLLAMA_BASE_URL=http://127.0.0.1:1` | `{"llmProvider":"ollama","reachable":false}` | `npm run test:e2e:outage` | 1, 3(`@outage`), 4(태그 없는 4개), 5 |
| `real` (수동) | `LLM_PROVIDER=ollama` + `ollama serve` | `{"llmProvider":"ollama","reachable":true}` | `npm run test:e2e:real` | 1, 4(태그 없는 4개), 5 |

- worker 기동: `ai-interview-worker` 레포 루트에서 venv를 활성화하고 `<환경변수> uvicorn app.main:app --port 8000`. Kafka Consumer를 켠 worker는 하나만 띄운다(채점·리포트용).
- 시작 점검: `e2e/global-setup.ts`가 테스트 전에 worker `GET /health/llm`을 호출해 기대값과 다르거나 응답이 없으면 바로 실패한다. 메시지에 기대 모드·실제 응답·worker 기동 명령이 나온다.
- 모드 전용 시나리오는 태그(`{ tag: '@fake' }`)를 달고, `playwright.config.ts`가 다른 모드 태그를 `grepInvert`로 뺀다. 태그 없는 시나리오는 모든 모드에서 돈다.
- 대기 한도(테스트 timeout, 질문 생성 대기)는 모드별로 `e2e/support/llm-mode.ts`의 `MODE_LIMITS`에 있다. 앱·worker의 시간 제한·예산 값은 바꾸지 않는다.
- 클릭·입력은 모든 모드에서 15초 안에 요소를 찾지 못하면 실패한다(`playwright.config.ts`의 `actionTimeout`). `waitForResponse`·`waitForRequest`·API 요청의 기본 제한도 15초가 되므로, LLM 응답을 기다리는 곳에는 `QUESTION_TIMEOUT_MS`처럼 `timeout`을 따로 준다. `waitForURL`에는 적용되지 않는다.

| 모드 | 동작 | 소요 (실측 2026-12-11) |
| --- | --- | --- |
| fake | 질문 생성 수백 ms. Q2·Q4는 꼬리 질문(5문항 기준 MAIN·FOLLOW_UP·MAIN·FOLLOW_UP·MAIN), 채점·리포트는 면접 종료 직후 완료 | 전체 약 1.7분 (시나리오 2 면접 완료 테스트 약 54초, 대부분 문항당 8초인 침묵 자동 제출 대기). finish → 대시보드 약 0.2초 (옛 흐름, 2026-12-21). 새 이벤트 흐름은 약 2.4초 (시나리오 2, compose에서 다른 E2E 묶음과 동시에 1회, 2026-12-31) |
| outage | 꼬리 질문 차례에 즉시 MAIN 대체(배지 없음). 문항 채점 `FAILED`, 재시도 뒤 DLQ로 세션 `FAILED`. 새 이벤트 흐름은 첫 채점이 최종 실패하면 바로 `FAILED`라 다른 문항은 `ANALYZING`일 수 있다 | 전체 약 1.4분 (침묵 자동 제출 4초일 때 측정. 8초로 바뀌어 약 20초 늘어난다). finish → 세션 `FAILED`: 새 이벤트 흐름은 시나리오 3에서 약 11초, 쉬지 않고 답한 API 면접은 44~51초 (compose, 2026-12-31). 옛 흐름은 시나리오 3에서 약 31초. 한도 120초 |
| real | 로컬 Ollama. 꼬리 질문 7~13초, 채점 9~22초. 꼬리 질문은 제한 시간을 넘기면 MAIN으로 대체될 수 있다 | 수동 실행용. 완료 기준에 넣지 않는다 |

## 명령

```bash
npm run test:e2e           # 기본 fake 모드: 시나리오 1·2·4·5·6·7·8·9·10 (가짜 카메라·마이크·STT). 실제 STT 제외
npm run test:e2e:outage    # outage 모드: 시나리오 1·3·5·8·9·10과 시나리오 4의 태그 없는 테스트
npm run test:e2e:real      # real 모드(로컬 Ollama, 수동): 시나리오 1
npm run test:e2e:real-stt  # 실제 Web Speech API 인식 (네트워크·Google 음성 서비스 필요). E2E_LLM_MODE 기본 fake
npx playwright show-report # 마지막 실행 HTML 리포트 (playwright-report/)
```

fake·outage 모드는 질문이 고정 문장이거나 지식 베이스 본질문이라 결과가 매번 같다. 질문 문장 자체가 아니라 형태(질문 존재, 유형 배지, 진행 수, 상태 코드)와 Core API 상태(`status`, `analysisStatus`)를 검사한다.

## 구성

| 파일 | 내용 |
| --- | --- |
| `fixtures.ts` | `account`(실행마다 UUID loginId로 가입, 비밀번호 랜덤), `accountCleanup`(끝나면 만든 계정 탈퇴), `authedPage`(API 로그인 → Refresh Token을 앱 저장소에 주입), 모든 페이지에 getUserMedia 기록기 |
| `support/fake-speech.ts` | 가짜 `SpeechRecognition`·`webkitSpeechRecognition`(`addInitScript`). `speak()`이 중간·최종 결과를 흘리고 멈춘다. `failRecognition()`은 인식을 오류로 끝내고, `removeSpeechRecognition`은 미지원 브라우저를 흉내 낸다 |
| `support/media-tracker.ts` | getUserMedia 스트림 기록 → 화면을 떠난 뒤 live 트랙 0 확인. `endTracks()`는 장치 분리처럼 트랙을 끝낸다 |
| `global-setup.ts` | 시작 점검: worker `/health/llm`이 `E2E_LLM_MODE` 기대값과 같은지 |
| `support/llm-mode.ts` | 모드 정의, `/health/llm` 기대값, worker 기동 명령, 모드별 대기 한도, 제외 태그 |
| `support/interview.ts` | 대기실 카메라 재생 확인, 세션 생성(`startInterview`), 질문 표시 확인, 가짜 STT로 남은 모든 문항 답변·종료(`answerAllQuestions`), 남은 시간 읽기(`remainingSec`) |
| `support/sessions.ts` | 데이터 준비용 면접 API 호출: 세션 생성(`createSessionApi`), 모든 문항 답변(`answerAllApi`), `finishApi`, 면접 한 번 끝까지(`runInterviewApi`), 이력 조회(`listSessionsApi`) |
| `support/report.ts` | 면접 종료 뒤 리포트 결과 확인: 세션 조회 API(`waitForSessionOutcome`) + 결과 화면·SSE 알림(`expectReportOutcome`), FAILED 재분석(`requestReanalysis`) |
| `scenario-1-login-lobby.spec.ts` | (모든 모드) 화면 폼 로그인 → 카메라 재생·마이크 레벨 → 직군·경력 → 세션 생성 → 첫 질문·`Q1 / maxQuestions` / (AIS-86) 로그인 상태 유지 체크 안 함 → 새 탭(같은 context)은 로그인 화면, 체크 → 새 탭에서도 `/history` 유지 |
| `scenario-2-interview-loop.spec.ts` | (`@fake`) 발화 → 침묵 카운트다운 → 자동 제출 202 → Q2 꼬리 질문 배지(필수) → `maxQuestions` → 마지막 202 뒤 `finish` → `/report/:id` → 트랙·STT 정리 → 문항 `analysisStatus` `COMPLETED`·세션 `COMPLETED` → SSE `REPORT_READY` 알림·리포트 대시보드. 두 번째 테스트: 종료 확인창 포커스·Esc 취소 → 모든 문항을 빈 답변 확인창으로 넘김 → `finish` 202 `NO_ANSWER` → 리포트 화면·이력에 `답변이 없어 종료됨` |
| `scenario-3-llm-outage.spec.ts` | (`@outage`) 같은 면접 루프에서 모든 문항이 MAIN(꼬리 질문 차례에 배지 없음) → 종료 → 세션 `FAILED`(폴링 한도 120초)·`FAILED` 문항 1개 이상, `COMPLETED` 문항 0개 → SSE `REPORT_FAILED` 알림·실패 안내 → 재분석 → `ANALYZING` |
| `scenario-4-history-notifications.spec.ts` | 이력·리포트 접근·알림 (아래 "이력·알림 검사") |
| `scenario-5-profile.spec.ts` | (모든 모드) 계정 설정(`/account`) 내 프로필 조회·수정·중복 전화번호 (아래 "프로필 검사") |
| `scenario-6-voice-only.spec.ts` | (`@fake`) 일반 사용자: 텍스트 입력 없음, 음성 인식 막힘 → 시간은 계속 흐름 → 다시 연결 → 인식 내용 유지 / 카메라 끊김 → 다시 연결 → 미리보기 복구, 음성 인식 유지 / 미지원 브라우저의 대기실 차단 / 관리자(`/users/me` 응답의 `role`만 `ROLE_ADMIN`으로 바꿈): 미지원 브라우저에서 시작해 텍스트로 답변 제출 |
| `scenario-8-signup-email.spec.ts` | (모든 모드, AIS-84) 화면 회원가입: 인증 코드 받기 → 재발송 60초 표시 → 틀린 코드 안내 → Mailpit 코드로 확인 → 비밀번호 확인 불일치 안내·버튼 꺼짐(AIS-90) → 가입 → `/setup` / 이미 가입된 이메일은 로그인 탭 안내 / `/oauth2/callback?linkToken=`: 없는 토큰은 실제 계정 서비스 `401 INVALID_OAUTH2_LINK_TOKEN` → 로그인 화면 안내, 연결 성공은 `oauth2/link` 응답만 이 계정의 실제 토큰으로 바꿔 `/setup`까지 (Google 실제 로그인은 사람 확인) |
| `scenario-9-account-recovery.spec.ts` | (모든 모드, AIS-85) 아이디 찾기: 코드 받기(가입 여부를 단정하지 않는 안내) → Mailpit 코드(제목 `[AI 면접] 아이디 찾기 인증 코드`) → 아이디 표시 → 로그인 탭에 채움 / 비밀번호 찾기: 아이디·이메일 → 코드(`[AI 면접] 비밀번호 재설정 인증 코드`) → 새 비밀번호 → 이전 비밀번호 API 로그인 `401` → 새 비밀번호로 화면 로그인 → `/setup` / 계정 설정(`/account`) 비밀번호 변경 → 로그인 화면·안내 → 다른 기기 Refresh Token 폐기 확인 → 새 비밀번호로 다시 로그인 → `/account` |
| `scenario-10-withdrawal.spec.ts` | (모든 모드, AIS-87) 계정 설정(`/account`) 회원 탈퇴: 틀린 비밀번호 안내 → 탈퇴 → 로그인 화면·안내, 다른 탭도 로그아웃 → 같은 계정 API 로그인 `401` → 같은 아이디·이메일로 재가입 |
| `scenario-7-resume.spec.ts` | (`@fake`) Q2에서 탭을 닫음 → 새 탭 이력의 `진행 중` 행(24시간 안내) → 이어하기 → 나가 있던 만큼 줄어든 남은 시간 → 끝까지 답변 → 리포트 `COMPLETED` / 발화 뒤 새로고침 → 인식한 답변과 남은 시간 유지 → 이어 말해 제출한 `answerText`에 새로고침 전 내용 포함 |
| `real-stt/` | 실제 음성 인식 (아래) |

- 가짜 장치: `--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`, 권한 `camera`·`microphone` 허용, `--autoplay-policy=no-user-gesture-required`(마이크 레벨 AudioContext).
- 침묵·제한 시간은 앱 설정(`src/lib/interview-config.ts`)을 그대로 쓴다. 테스트용 분기를 앱에 넣지 않는다.
- 매번 새 계정이라 재실행해도 데이터 충돌이 없다.
- 테스트가 끝나면(실패 포함) 만든 계정을 탈퇴 API로 지운다(`fixtures.ts`의 `accountCleanup`, AIS-87). 면접·리포트도 함께 지워진다.
  - 계정은 `newTestAccount()`로만 만든다. 테스트가 비밀번호를 바꾸면 `account.password`도 바꿔 둔다.
  - 지우지 못하면 `[e2e] 경고: 테스트 계정 …` 로그만 남기고 테스트 결과는 바꾸지 않는다. 실행을 강제로 끝내면 그때 만든 계정이 남는다.
  - 남은 계정은 아이디 `e2e_` + 16진수 24자, 이메일 `<아이디>@example.com`으로 알아본다.

## real-stt

1. 음성 파일 만들기 (한 번): `bash e2e/real-stt/make-answer-wav.sh`
   - pip 가상환경(`node_modules/.cache/e2e-tts`)에 gTTS(MIT)·imageio-ffmpeg(BSD-2)를 받아 한국어 문장을 합성하고 16kHz mono wav(약 12초, 앞 1초·뒤 2초 무음)로 저장한다. sudo 불필요, 인터넷 필요.
   - 결과 `e2e/real-stt/fixtures/answer-ko.wav`는 외부 TTS 출력이라 커밋하지 않는다(.gitignore). 직접 녹음한 파일을 같은 경로에 두어도 된다(16kHz 이상 mono PCM wav). 이때 `real-stt.spec.ts`의 기대 키워드를 맞춘다.
2. `npm run test:e2e:real-stt` — Chrome이 `--use-file-for-fake-audio-capture=<wav>%noloop`로 파일을 마이크 입력처럼 받고, 자막과 제출된 `answerText`에 기대 키워드가 들어 있는지(7개 중 4개 이상) 본다. headless로 동작한다.

**주의**: Chrome의 인자 없는 `SpeechRecognition.start()`는 시스템 기본 마이크를 직접 열어 가짜 오디오 파일을 받지 못한다(headless·headed 모두 `no-speech`). 테스트는 `start()`를 감싸 getUserMedia의 가짜 마이크 트랙으로 `start(track)`을 호출한다(앱 코드는 그대로). 인식 자체는 실제 Web Speech API다.

## 리포트 화면 검사 (AIS-26)

시나리오 2(fake)·3(outage)는 면접을 끝내 `/report/:sessionId`로 이동한 뒤 `support/report.ts`의 `expectReportOutcome(page, request, accessToken, sessionId, 'COMPLETED' | 'FAILED', { timeoutMs })`로 결과를 확인한다. 앱은 리포트 화면을 폴링하지 않으므로, 분석 대기 화면이 결과 화면으로 바뀌는 것은 SSE 알림이나 첫 진입 시 세션 조회 결과다.

| 결과 | 시나리오 | 검사 |
| --- | --- | --- |
| `COMPLETED` | 2 (fake) | 세션 `COMPLETED`(API) · 새로고침 없이 대시보드(종합 점수, 범주 4개, 문항별 피드백 수 = 출제 문항 수) · 벨 읽지 않음 배지와 알림 메뉴 `면접 리포트가 완성되었습니다`(SSE `REPORT_READY`) |
| `FAILED` | 3 (outage) | 세션 `FAILED`(API) · 실패 안내와 `다시 분석 요청하기` 버튼 · 벨 배지와 알림 메뉴 `리포트 생성에 실패했습니다`(SSE `REPORT_FAILED`) · `requestReanalysis`: 버튼 → `finish` 202(`ANALYZING`) → 분석 대기 화면, 세션 `ANALYZING` |

- 결과 화면이 처음 보인 시각(`screenVisibleAt`)을 함께 돌려준다. 시나리오가 finish 요청 시각과의 차이를 `dashboardAfterFinishMs`·`failedScreenAfterFinishMs` 주석으로 남긴다.
- 세션 조회 토큰은 fixture `tokens.accessToken`(API 로그인)을 쓴다. 앱이 쓰는 토큰과 따로다.
- 재분석 뒤 결과(다시 `FAILED`)는 기다리지 않는다. outage worker가 계속 실패시키므로 같은 계정의 세션이 나중에 다시 `FAILED`가 된다.
- SSE 401 재연결·재연결 후 상태 재조회는 실제 서버로 재현하기 어려워 단위 테스트(`src/api/notifications.test.ts`, `src/components/report/report-view.test.tsx`)에서 검사한다.

## 이력·알림 검사 (AIS-26, 시나리오 4)

사람이 브라우저로 확인하던 이력·리포트·알림 항목을 옮겼다. 세션 준비는 `support/sessions.ts`(Core API)로 하고, 화면은 page로 검사한다. 네트워크 가로채기(`page.route`)는 테스트 코드에서만 쓴다.

| 테스트 | 모드 | 준비 | 검사 |
| --- | --- | --- | --- |
| 이력 목록·점수·평균·더 보기 | `@fake` | 빈 계정으로 `/history`를 열어 앱이 보내는 이력 요청의 `size`(페이지 크기)를 읽고, 진행 중 세션 `size - 1`개 + 완료 면접 2회(API로 답변·종료, `COMPLETED` 대기)를 만든다 | 첫 페이지 `size`행 · 맨 위 2행 `분석 완료`·직무·점수·`/report/:id` 링크 · `총 면접 n회` · 평균 점수(API 점수 평균)와 `(최근 size회)` · `더 보기` → 전체 행, 버튼·"최근" 문구 사라짐 · 행 클릭 → 대시보드 |
| 빈 이력 | 모든 모드 | 새 계정 | `아직 진행한 면접이 없어요` · `첫 모의 면접 시작하기` → `/setup` |
| 이력 오류·재시도 | 모든 모드 | `page.route`로 이력 GET을 500(공통 에러 형식)으로 바꾼다. `다시 시도` 전까지만 | 오류 안내(`role=alert`, 서버 메시지) → `다시 시도` → 실제 API 200 → 빈 상태 |
| 다른 계정 리포트 | 모든 모드 | 다른 계정으로 세션 생성(API) | 세션 조회 404 · `면접 기록을 찾을 수 없습니다`, 재시도 버튼 없음 · `면접 이력 보기` → `/history` |
| 토스트 보러가기 | `@fake` | API로 모든 문항 답변 → `/history`에서 SSE 연결(subscribe 200)을 기다린 뒤 API로 `finish` | 이력 화면에서 `REPORT_READY` 토스트(종합 점수) · 같은 알림으로 이력 행이 `분석 완료`로 바뀜 · `보러가기` → `/report/:id` 대시보드 |
| 로그아웃 SSE 종료 | 모든 모드 | `/history`에서 subscribe 200 | 사용자 메뉴 → 로그아웃 → `/login` · 모든 subscribe 요청이 끝남(`requestfinished`·`requestfailed`) · 3초 동안 새 subscribe 요청 없음(재시도 간격 1초) |

- 이력 페이지 크기는 앱 코드(`HISTORY_PAGE_SIZE`)를 바꾸지 않고 요청에서 읽는다. 크기가 바뀌어도 테스트가 따라간다.
- dev 서버는 React StrictMode라 첫 이력 조회가 한 번 취소되고 다시 나간다. 오류 테스트는 그래서 횟수가 아니라 `다시 시도` 전/후로 가로챈다.
- 토스트 테스트는 `toastAfterFinishMs` 주석(finish → 토스트 표시 시간)을 남긴다.

## 프로필 검사 (AIS-60, 시나리오 5)

| 테스트 | 준비 | 검사 |
| --- | --- | --- |
| 조회·수정·새로고침 | 새 계정(일반 가입) | 가입 이름·이메일 표시 · `연동된 소셜 계정이 없습니다.`(API `oauthConnections` `[]`) · 이름·전화번호(랜덤)·생년월일·성별 수정 → PATCH 200 · 저장 토스트 · 사용자 메뉴 이름 갱신·`계정 설정` 메뉴 → `/account` · 새로고침 뒤에도 바뀐 값 · API 조회 값 일치 |
| 중복 전화번호 | 다른 계정이 API로 전화번호를 먼저 등록 | 같은 번호로 저장 → PATCH 409 · 전화번호 필드 `aria-invalid`·오류 문구 · API 조회 값은 그대로 `null` |

- Google 연동 표시(제공자·연동일)는 E2E에서 실제 OAuth를 돌릴 수 없어 단위 테스트(`src/components/account/profile-section.test.tsx`)로 검증한다.
