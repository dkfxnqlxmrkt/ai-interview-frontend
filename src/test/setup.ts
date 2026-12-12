import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import { clearTokens } from '@/auth/token-store'
import { mockedResponseViolation } from '@/test/contracts'
import { installAudioContext, installMediaElementStubs, uninstallMediaDevices } from '@/test/media'
import { server } from '@/test/server'
import { uninstallSpeechRecognition } from '@/test/speech'

// 백엔드는 호출하지 않는다. 핸들러가 없는 요청은 기록해 테스트 끝에 실패시킨다.
const unhandled: string[] = []
// 목 응답은 backend 계약(JSON Schema)에 맞아야 한다 (AIS-31). 위반은 테스트 끝에 실패시킨다
const contractChecks: Promise<string | null>[] = []
beforeAll(() => {
  server.listen()
  // 핸들러가 없는 요청(= 실제 백엔드 호출 시도)은 테스트를 실패시킨다
  server.events.on('request:unhandled', ({ request }) => {
    unhandled.push(`${request.method} ${request.url}`)
  })
  server.events.on('response:mocked', ({ request, response }) => {
    contractChecks.push(mockedResponseViolation(request, response).catch((e: unknown) => String(e)))
  })
  installAudioContext()
  installMediaElementStubs()
})

afterEach(async () => {
  const leaked = unhandled.splice(0)
  const violations = (await Promise.all(contractChecks.splice(0))).filter((v) => v !== null)
  cleanup()
  server.resetHandlers()
  // 토큰 저장소는 모듈 상태라 테스트 사이에 초기화한다
  clearTokens('logout')
  window.localStorage.clear()
  window.sessionStorage.clear()
  uninstallMediaDevices()
  uninstallSpeechRecognition()
  vi.useRealTimers()
  if (leaked.length > 0) throw new Error(`모킹되지 않은 요청: ${leaked.join(', ')}`)
  if (violations.length > 0) throw new Error(`목 응답이 계약과 다르다:\n${violations.join('\n')}`)
})

afterAll(() => server.close())
