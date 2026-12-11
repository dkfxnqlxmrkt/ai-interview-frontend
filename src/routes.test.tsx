import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { routes } from '@/routes'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

describe('라우트', () => {
  it('루트 경로는 로그인 화면으로 이동한다', async () => {
    const router = renderAt('/')
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('없는 경로는 로그인 화면으로 이동한다', async () => {
    const router = renderAt('/no-such-page')
    await screen.findByRole('heading', { level: 1 })
    expect(router.state.location.pathname).toBe('/login')
  })

  it.each([
    ['/setup', '면접 설정 및 장비 점검 | ai-interview'],
    ['/interview', '모의 면접 진행 중 | ai-interview'],
    ['/history', '내 면접 이력 | ai-interview'],
    ['/report?status=FAILED', '면접 결과 리포트 | ai-interview'],
  ])('%s 화면을 렌더링하고 문서 제목을 설정한다', async (path, title) => {
    renderAt(path)
    await screen.findAllByRole('heading')
    expect(document.title).toBe(title)
  })
})
