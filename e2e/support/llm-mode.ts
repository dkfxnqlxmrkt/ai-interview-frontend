// E2E LLM 모드 (AIS-59). AI Worker의 LLM 설정에 따라 시나리오와 대기 한도가 달라진다.
// worker 쪽 기동 방법·확인 엔드포인트: ai-interview-worker/docs/e2e-llm-modes.md
// - fake(기본): LLM_PROVIDER=fake. 꼬리 질문·채점·리포트가 매번 같은 결과로 바로 나온다
// - outage: LLM_PROVIDER=ollama, OLLAMA_BASE_URL=http://127.0.0.1:1. 꼬리 질문은 MAIN 대체, 채점·리포트는 FAILED
// - real: 로컬 Ollama. 수동 실행용(느림)

export const LLM_MODES = ['fake', 'outage', 'real'] as const
export type LlmMode = (typeof LLM_MODES)[number]

export const WORKER_BASE_URL = process.env.E2E_WORKER_BASE_URL ?? 'http://localhost:8000'

export function currentLlmMode(): LlmMode {
  const raw = process.env.E2E_LLM_MODE ?? 'fake'
  if (!(LLM_MODES as readonly string[]).includes(raw)) {
    throw new Error(`E2E_LLM_MODE는 ${LLM_MODES.join('|')} 중 하나다 (받은 값: ${raw})`)
  }
  return raw as LlmMode
}

/** worker GET /health/llm 응답 */
export type WorkerLlmHealth = { llmProvider: string; reachable: boolean }

/** 모드별 /health/llm 기대값 */
export const EXPECTED_HEALTH: Record<LlmMode, WorkerLlmHealth> = {
  fake: { llmProvider: 'fake', reachable: true },
  outage: { llmProvider: 'ollama', reachable: false },
  real: { llmProvider: 'ollama', reachable: true },
}

/** 모드별 worker 기동 명령 (ai-interview-worker 레포 루트, venv 활성화) */
export const WORKER_START_COMMAND: Record<LlmMode, string> = {
  fake: 'LLM_PROVIDER=fake uvicorn app.main:app --port 8000',
  outage: 'LLM_PROVIDER=ollama OLLAMA_BASE_URL=http://127.0.0.1:1 uvicorn app.main:app --port 8000',
  real: 'LLM_PROVIDER=ollama uvicorn app.main:app --port 8000 (먼저 ollama serve)',
}

/** 모드별 대기 한도 */
export const MODE_LIMITS: Record<LlmMode, { testTimeoutMs: number; questionTimeoutMs: number }> = {
  // fake·outage: 질문 생성은 수백 ms. 시간은 대부분 침묵 자동 제출(문항당 약 10초)과 리포트 대기다
  fake: { testTimeoutMs: 3 * 60_000, questionTimeoutMs: 30_000 },
  // outage: 세션 FAILED 대기 한도는 시나리오 3의 120초 (걸리는 시간은 README "LLM 모드")
  outage: { testTimeoutMs: 5 * 60_000, questionTimeoutMs: 30_000 },
  // real: 로컬 CPU Ollama는 꼬리 질문 생성에 수 초~수십 초 걸린다
  real: { testTimeoutMs: 15 * 60_000, questionTimeoutMs: 180_000 },
}

/**
 * 이 모드에서 제외할 테스트 태그. 태그가 없는 테스트(시나리오 1 등)는 모든 모드에서 돈다.
 * 모드 전용 시나리오는 `{ tag: '@fake' }`처럼 모드 이름 태그를 단다.
 */
export function excludedModeTags(mode: LlmMode): RegExp {
  const others = LLM_MODES.filter((m) => m !== mode)
  return new RegExp(others.map((m) => `@${m}\\b`).join('|'))
}

/** worker /health/llm이 모드 기대값과 같은지 확인한다. 다르거나 응답이 없으면 실패 메시지를 담아 던진다 */
export async function assertWorkerMode(mode: LlmMode, baseUrl = WORKER_BASE_URL): Promise<WorkerLlmHealth> {
  const expected = EXPECTED_HEALTH[mode]
  const url = `${baseUrl}/health/llm`
  const howTo = [
    `worker를 ${mode} 모드로 띄운다 (ai-interview-worker 레포 루트, venv 활성화):`,
    `  ${WORKER_START_COMMAND[mode]}`,
    '자세한 내용: ai-interview-worker/docs/e2e-llm-modes.md, e2e/README.md "LLM 모드"',
    `다른 모드로 돌리려면 E2E_LLM_MODE=${LLM_MODES.join('|')} (지금: ${mode})`,
  ].join('\n')

  let actual: WorkerLlmHealth
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000) })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    actual = (await response.json()) as WorkerLlmHealth
  } catch (error) {
    throw new Error(
      `[e2e] AI Worker LLM 모드 확인 실패: ${url} 응답 없음 (${(error as Error).message})\n` +
        `기대 모드: ${mode} ${JSON.stringify(expected)}\n${howTo}`,
      { cause: error },
    )
  }

  if (actual.llmProvider !== expected.llmProvider || actual.reachable !== expected.reachable) {
    throw new Error(
      `[e2e] AI Worker LLM 모드가 E2E_LLM_MODE=${mode}와 다르다\n` +
        `기대: ${JSON.stringify(expected)}\n실제: ${JSON.stringify(actual)} (${url})\n${howTo}`,
    )
  }
  return actual
}
