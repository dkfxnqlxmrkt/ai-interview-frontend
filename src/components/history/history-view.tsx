import { useState } from 'react'
import { Link } from 'react-router'
import { ChevronRight, CircleAlert, CircleCheck, Loader2, MicVocal, PlayCircle } from 'lucide-react'
import { useAuth } from '@/auth/auth-context'
import { buttonVariants } from '@/components/ui/button'
import { SegmentedControl, TestControlBar } from '@/components/test-controls'
import { CAREER_LABEL, HISTORY, type HistoryItem, type InterviewStatus } from '@/lib/mock-data'
import { cn } from '@/lib/utils'

const STATUS_META: Record<InterviewStatus, { label: string; className: string; icon: typeof CircleCheck }> = {
  COMPLETED: { label: '분석 완료', className: 'bg-success/10 text-success', icon: CircleCheck },
  ANALYZING: { label: '분석 중', className: 'bg-secondary text-secondary-foreground', icon: Loader2 },
  FAILED: { label: '분석 실패', className: 'bg-destructive/10 text-destructive', icon: CircleAlert },
  IN_PROGRESS: { label: '진행 중', className: 'bg-muted text-muted-foreground', icon: PlayCircle },
}

/** mock 항목 id('iv-1042')에서 데모 세션 id를 뽑는다. 이력 API 연동(AIS-26) 때 sessionId로 바꾼다 */
function demoSessionId(item: HistoryItem, index: number) {
  return item.id.replace(/\D/g, '') || String(index + 1)
}

function hrefFor(item: HistoryItem, index: number) {
  const sessionId = demoSessionId(item, index)
  return item.status === 'IN_PROGRESS' ? `/interview/${sessionId}` : `/report/${sessionId}?status=${item.status}`
}

export function HistoryView() {
  const { user } = useAuth()
  const [dataState, setDataState] = useState<'filled' | 'empty'>('filled')
  const items = dataState === 'filled' ? HISTORY : []
  const completed = items.filter((i) => i.score !== null)
  const avg = completed.length ? Math.round(completed.reduce((s, i) => s + (i.score ?? 0), 0) / completed.length) : null

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
      <TestControlBar>
        <SegmentedControl
          label="이력 데이터"
          value={dataState}
          onChange={setDataState}
          options={[
            { value: 'filled', label: '이력 있음' },
            { value: 'empty', label: '이력 없음' },
          ]}
        />
      </TestControlBar>

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">내 면접 이력</h1>
          <p className="text-muted-foreground">{user?.name ?? '회원'}님이 진행한 모의 면접 기록입니다.</p>
        </div>
        {items.length > 0 && (
          <dl className="flex gap-6 rounded-2xl border bg-card px-5 py-3">
            <div>
              <dt className="text-xs text-muted-foreground">총 면접</dt>
              <dd className="font-mono text-xl font-medium tabular-nums">{items.length}회</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">평균 점수</dt>
              <dd className="font-mono text-xl font-medium tabular-nums">{avg ?? '-'}점</dd>
            </div>
          </dl>
        )}
      </div>

      {items.length === 0 ? (
        <section className="flex flex-col items-center gap-4 rounded-2xl border border-dashed bg-card px-6 py-16 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-secondary">
            <MicVocal className="size-7 text-primary" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-1">
            <h2 className="font-bold">아직 진행한 면접이 없어요</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              첫 모의 면접을 시작하고 AI 코칭 리포트를 받아보세요.
            </p>
          </div>
          <Link to="/setup" className={buttonVariants({ size: 'lg', className: 'h-10 px-4' })}>
            첫 면접 시작하기
          </Link>
        </section>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-2xl border bg-card">
          {items.map((item, index) => {
            const meta = STATUS_META[item.status]
            return (
              <li key={item.id} className="not-last:border-b">
                <Link
                  to={hrefFor(item, index)}
                  className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none md:px-5"
                >
                  <div className="flex flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
                    <span className="font-mono text-sm text-muted-foreground tabular-nums sm:w-24">{item.date}</span>
                    <span className="font-medium">
                      {item.role}
                      <span className="ml-1.5 text-sm font-normal text-muted-foreground">
                        · {CAREER_LABEL[item.career]}
                      </span>
                    </span>
                  </div>
                  <span
                    className={cn(
                      'flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap',
                      meta.className,
                    )}
                  >
                    <meta.icon
                      className={cn('size-3.5', item.status === 'ANALYZING' && 'animate-spin')}
                      aria-hidden="true"
                    />
                    {meta.label}
                  </span>
                  <span className="w-12 text-right font-mono text-lg font-medium tabular-nums">
                    {item.score ?? <span className="text-muted-foreground">-</span>}
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
