import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import { clearTokens } from '@/auth/token-store'
import { routes } from '@/routes'
import { mockedResponseViolation, restSchema, restSchemaFiles } from '@/test/contracts'
import { installAudioContext, installMediaElementStubs, installMediaStream, uninstallMediaDevices } from '@/test/media'
import { server } from '@/test/server'
import { uninstallSpeechRecognition } from '@/test/speech'
// lazy 라우트 화면을 미리 불러온다 (아래 첫 렌더링 준비 참고)
import '@/pages/account-page'
import '@/pages/history-page'
import '@/pages/interview-page'
import '@/pages/report-page'
import '@/pages/setup-page'

// 백엔드는 호출하지 않는다. 핸들러가 없는 요청은 기록해 테스트 끝에 실패시킨다.
const unhandled: string[] = []
// 목 응답은 backend 계약(JSON Schema)에 맞아야 한다 (AIS-31). 위반은 테스트 끝에 실패시킨다
const contractChecks: Promise<string | null>[] = []
beforeAll(async () => {
  server.listen()
  // 핸들러가 없는 요청(= 실제 백엔드 호출 시도)은 테스트를 실패시킨다
  server.events.on('request:unhandled', ({ request }) => {
    unhandled.push(`${request.method} ${request.url}`)
  })
  server.events.on('response:mocked', ({ request, response }) => {
    contractChecks.push(mockedResponseViolation(request, response).catch((e: unknown) => String(e)))
  })
  installAudioContext()
  installMediaStream()
  installMediaElementStubs()
  // 첫 렌더링 준비 (AIS-75): 화면 모듈 로딩·스키마 컴파일·React와 jsdom 초기화는 파일마다 처음 한 번 든다.
  // 테스트 안에서 하면 부하가 있을 때 첫 테스트의 findBy·waitFor 대기(1초)를 다 쓰므로 여기서 끝낸다
  restSchemaFiles().forEach(restSchema)
  render(createElement(RouterProvider, { router: createMemoryRouter(routes, { initialEntries: ['/login'] }) }))
  // 시작 때 /refresh(기본 401)가 끝나야 로그인 화면이 나온다
  await screen.findAllByRole('heading')
  cleanup()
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
