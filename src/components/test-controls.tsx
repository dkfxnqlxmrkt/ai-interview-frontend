import { FlaskConical } from 'lucide-react'
import { cn } from '@/lib/utils'

export function TestControlBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-dashed border-primary/30 bg-secondary/60 px-3 py-2',
        className,
      )}
    >
      <span className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-secondary-foreground">
        <FlaskConical className="size-3.5" aria-hidden="true" />
        테스트 컨트롤
      </span>
      {children}
    </div>
  )
}

type Option<T extends string> = { value: T; label: string }

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: Option<T>[]
  onChange: (value: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center rounded-lg bg-card p-0.5 ring-1 ring-border">
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
              active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
