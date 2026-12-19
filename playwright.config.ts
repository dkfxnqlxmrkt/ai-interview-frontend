import { defineConfig, devices } from '@playwright/test'
import { currentLlmMode, excludedModeTags, MODE_LIMITS } from './e2e/support/llm-mode'
import { REAL_STT_WAV } from './e2e/support/paths'

// E2E 테스트 설정. 실제 Core API(backend)·AI Worker가 떠 있어야 한다 (e2e/README.md).
// - chromium: 기본 시나리오 (npm run test:e2e). 가짜 SpeechRecognition을 주입한다.
// - real-stt: Google Chrome의 실제 Web Speech API 인식 (npm run test:e2e:real-stt). 기본 실행에서 제외한다.
// - LLM 모드(E2E_LLM_MODE=fake|outage|real, 기본 fake): 시작 전에 worker 모드를 확인하고(globalSetup),
//   다른 모드 전용 시나리오(@fake·@outage·@real 태그)를 제외한다. 태그 없는 시나리오는 모든 모드에서 돈다.

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

/** 가짜 카메라·마이크 장치와 권한 팝업 자동 허용. 오디오 분석(AudioContext)이 사용자 동작 없이 시작되게 한다 */
const FAKE_MEDIA_ARGS = [
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  '--autoplay-policy=no-user-gesture-required',
]

const LLM_MODE = currentLlmMode()

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  grepInvert: excludedModeTags(LLM_MODE),
  // fake·outage는 LLM 호출이 바로 끝나거나 바로 실패한다. real(로컬 Ollama)만 길게 잡는다
  timeout: MODE_LIMITS[LLM_MODE].testTimeoutMs,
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
    // 없는 요소를 클릭·입력할 때 테스트 timeout까지 기다리지 않고 빨리 실패한다 (expect.timeout과 같은 값).
    // waitForResponse·waitForRequest·API 요청의 기본값도 된다. LLM 응답을 기다리는 곳은 timeout을 따로 준다
    actionTimeout: 15_000,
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
