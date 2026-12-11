import { act, render, screen } from '@testing-library/react'
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import userEvent from '@testing-library/user-event'
import { RouteTransitionIndicator } from '@/components/route-transition-indicator'

describe('RouteTransitionIndicator', () => {
  it('lazy 화면 모듈을 받는 동안 진행 표시를 보여주고, 끝나면 숨긴다', async () => {
    let resolveModule!: (value: { Component: () => React.ReactNode }) => void
    const router = createMemoryRouter(
      [
        {
          element: (
            <>
              <RouteTransitionIndicator />
              <Outlet />
            </>
          ),
          children: [
            { path: '/', element: <Link to="/next">다음</Link> },
            {
              path: '/next',
              lazy: () => new Promise((resolve) => (resolveModule = resolve)),
            },
          ],
        },
      ],
      { initialEntries: ['/'] },
    )
    render(<RouterProvider router={router} />)
    expect(screen.queryByText('화면을 불러오는 중...')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('link', { name: '다음' }))
    expect(await screen.findByText('화면을 불러오는 중...')).toBeInTheDocument()
    // 전환이 끝나기 전에는 이전 화면이 남아 있다
    expect(screen.getByRole('link', { name: '다음' })).toBeInTheDocument()

    await act(async () => resolveModule({ Component: () => <p>다음 화면</p> }))
    expect(await screen.findByText('다음 화면')).toBeInTheDocument()
    expect(screen.queryByText('화면을 불러오는 중...')).not.toBeInTheDocument()
  })
})
