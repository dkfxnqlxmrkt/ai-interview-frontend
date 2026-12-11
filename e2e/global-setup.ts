// 테스트 시작 전에 AI Worker LLM 모드가 E2E_LLM_MODE와 맞는지 확인한다. 다르면 시나리오를 돌리지 않고 바로 실패한다.
import { assertWorkerMode, currentLlmMode, WORKER_BASE_URL } from './support/llm-mode'

export default async function globalSetup() {
  const mode = currentLlmMode()
  const health = await assertWorkerMode(mode)
  console.log(`[e2e] LLM 모드 ${mode}: ${WORKER_BASE_URL}/health/llm ${JSON.stringify(health)}`)
}
