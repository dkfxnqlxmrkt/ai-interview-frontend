# E2E 테스트 (Playwright)

실제 Core API·AI Worker와 함께 브라우저에서 핵심 화면 흐름을 검증한다. 단위 테스트(Vitest, `src/**/*.test.ts(x)`)와 분리되어 있다.

## 실행 전제

| 구성 | 주소 | 기동 |
| --- | --- | --- |
| infra (PostgreSQL·Kafka) | `localhost:5432`, `localhost:9092` | `ai-interview-infra`의 docker compose |
| backend (local 프로필) | `http://localhost:8080` | `ai-interview-backend` README (예: `./gradlew bootRun`) |
| AI Worker (Ollama) | `http://localhost:8000` | `ai-interview-worker` README |
| frontend dev | `http://localhost:5173` | 이미 떠 있으면 재사용, 없으면 Playwright가 `npm run dev`로 띄운다 |

- 처음 한 번: `npx playwright install chromium` (sudo 불필요, `~/.cache/ms-playwright`)
- real-stt는 설치된 Google Chrome(`channel: 'chrome'`)을 쓴다.
- 주소를 바꾸려면 `E2E_BASE_URL`(frontend), `E2E_API_BASE_URL`(backend) 환경변수.

## 명령

```bash
npm run test:e2e           # 기본: 시나리오 1·2 (가짜 카메라·마이크·STT). 실제 STT 제외
npm run test:e2e:real-stt  # 실제 Web Speech API 인식 (네트워크·Google 음성 서비스 필요)
npx playwright show-report # 마지막 실행 HTML 리포트 (playwright-report/)
```

AI Worker가 로컬 LLM으로 질문을 만들어 문항마다 수 초~수십 초 걸린다. 질문 내용은 매번 다르므로 형태(질문 존재, 배지, 진행 수, 상태 코드)만 검사한다.

## 구성

| 파일 | 내용 |
| --- | --- |
| `fixtures.ts` | `account`(실행마다 UUID loginId로 가입, 비밀번호 랜덤), `authedPage`(API 로그인 → Refresh Token을 앱 저장소에 주입), 모든 페이지에 getUserMedia 기록기 |
| `support/fake-speech.ts` | 가짜 `SpeechRecognition`·`webkitSpeechRecognition`(`addInitScript`). `speak()`이 중간·최종 결과를 흘리고 멈춘다 |
| `support/media-tracker.ts` | getUserMedia 스트림 기록 → 화면을 떠난 뒤 live 트랙 0 확인 |
| `support/interview.ts` | 대기실 카메라 재생 확인, 세션 생성(`startInterview`), 질문 표시 확인 |
| `scenario-1-login-lobby.spec.ts` | 화면 폼 로그인 → 카메라 재생·마이크 레벨 → 직군·경력 → 세션 생성 → 첫 질문·`Q1 / maxQuestions` |
| `scenario-2-interview-loop.spec.ts` | 발화 → 침묵 카운트다운 → 자동 제출 202 → 다음 질문(꼬리 질문 배지) → `maxQuestions` → 마지막 202 뒤 `finish` → `/report/:id` → 트랙·STT 정리 |
| `real-stt/` | 실제 음성 인식 (아래) |

- 가짜 장치: `--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`, 권한 `camera`·`microphone` 허용, `--autoplay-policy=no-user-gesture-required`(마이크 레벨 AudioContext).
- 침묵·제한 시간은 앱 설정(`src/lib/interview-config.ts`)을 그대로 쓴다. 테스트용 분기를 앱에 넣지 않는다.
- 매번 새 계정이라 재실행해도 데이터 충돌이 없다. 테스트 계정·세션은 DB에 남는다(로컬 전용).

## real-stt

1. 음성 파일 만들기 (한 번): `bash e2e/real-stt/make-answer-wav.sh`
   - pip 가상환경(`node_modules/.cache/e2e-tts`)에 gTTS(MIT)·imageio-ffmpeg(BSD-2)를 받아 한국어 문장을 합성하고 16kHz mono wav(약 12초, 앞 1초·뒤 2초 무음)로 저장한다. sudo 불필요, 인터넷 필요.
   - 결과 `e2e/real-stt/fixtures/answer-ko.wav`는 외부 TTS 출력이라 커밋하지 않는다(.gitignore). 직접 녹음한 파일을 같은 경로에 두어도 된다(16kHz 이상 mono PCM wav). 이때 `real-stt.spec.ts`의 기대 키워드를 맞춘다.
2. `npm run test:e2e:real-stt` — Chrome이 `--use-file-for-fake-audio-capture=<wav>%noloop`로 파일을 마이크 입력처럼 받고, 자막과 제출된 `answerText`에 기대 키워드가 들어 있는지(7개 중 4개 이상) 본다. headless로 동작한다.

**주의**: Chrome의 인자 없는 `SpeechRecognition.start()`는 시스템 기본 마이크를 직접 열어 가짜 오디오 파일을 받지 못한다(headless·headed 모두 `no-speech`). 테스트는 `start()`를 감싸 getUserMedia의 가짜 마이크 트랙으로 `start(track)`을 호출한다(앱 코드는 그대로). 인식 자체는 실제 Web Speech API다.

## 이어 붙이기 (AIS-26)

시나리오 2는 `/report/:sessionId?status=ANALYZING`으로 이동한 데서 끝난다. SSE(`REPORT_READY`) 수신·리포트 대시보드 검사는 `startInterview`·`speak`로 면접을 끝낸 뒤 같은 페이지에서 이어서 쓴다.
