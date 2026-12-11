import { defineConfig, devices } from '@playwright/test'
import { REAL_STT_WAV } from './e2e/support/paths'

// E2E 테스트 설정. 실제 Core API(backend)·AI Worker가 떠 있어야 한다 (e2e/README.md).
// - chromium: 기본 시나리오 (npm run test:e2e). 가짜 SpeechRecognition을 주입한다.
// - real-stt: Google Chrome의 실제 Web Speech API 인식 (npm run test:e2e:real-stt). 기본 실행에서 제외한다.

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

/** 가짜 카메라·마이크 장치와 권한 팝업 자동 허용. 오디오 분석(AudioContext)이 사용자 동작 없이 시작되게 한다 */
const FAKE_MEDIA_ARGS = [
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  '--autoplay-policy=no-user-gesture-required',
]

export default defineConfig({
  testDir: './e2e',
  // AI Worker(Ollama LLM) 질문 생성이 문항마다 수 초~수십 초 걸린다
  timeout: 10 * 60 * 1000,
  expect: { timeout: 15_000 },
  // 같은 backend·Worker를 쓰므로 순서대로 실행한다
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    permissions: ['camera', 'microphone'],
    locale: 'ko-KR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /real-stt\//,
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { args: FAKE_MEDIA_ARGS },
      },
    },
    {
      name: 'real-stt',
      testMatch: /real-stt\/.*\.spec\.ts$/,
      use: {
        ...devices['Desktop Chrome'],
        // Playwright Chromium에는 Google 음성 인식 서비스가 없다. 설치된 Google Chrome을 쓴다
        channel: 'chrome',
        // %noloop: 파일을 끝까지 재생한 뒤 반복하지 않는다 (같은 답변이 다시 인식되지 않게)
        launchOptions: { args: [...FAKE_MEDIA_ARGS, `--use-file-for-fake-audio-capture=${REAL_STT_WAV}%noloop`] },
      },
    },
  ],
  // dev 서버가 이미 떠 있으면 그대로 쓴다 (strictPort 5173). backend·Worker는 띄우지 않는다
  webServer: {
    command: 'npm run dev',
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
