// Small UI kit on the AskoDev tokens: one primary action per view, 44px
// controls, visible focus, designed empty states.

import { useEffect, useId, useRef, type ReactNode } from 'react'
import { cn } from './format'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

export function Button({
  variant = 'secondary', className, children, size = 'md', ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <button
      {...rest}
      className={cn(
        'inline-flex select-none items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap',
        'transition-[background-color,transform,box-shadow] duration-150 active:scale-[0.98]',
        'disabled:pointer-events-none disabled:opacity-45',
        size === 'sm' && 'h-10 px-3 text-sm',
        size === 'md' && 'h-11 px-4 text-sm',
        size === 'lg' && 'h-13 px-6 text-base',
        variant === 'primary' && 'bg-primary text-primary-foreground shadow-glow-primary hover:bg-primary-hover',
        variant === 'secondary' && 'border border-border bg-surface-2 text-foreground hover:bg-surface-3',
        variant === 'ghost' && 'text-muted-foreground hover:bg-surface-2 hover:text-foreground',
        variant === 'danger' && 'border border-destructive/50 bg-destructive/10 text-destructive-text hover:bg-destructive/20',
        className,
      )}
    >
      {children}
    </button>
  )
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cn('rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5', className)}>
      {children}
    </div>
  )
}

export function SectionTitle({ children, hint, action }: { children: ReactNode; hint?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="text-lg font-semibold">{children}</h2>
        {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
      </div>
      {action}
    </div>
  )
}

export function Stat({
  label, value, hint, tone = 'default',
}: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'default' | 'lime' | 'good' | 'bad' }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-3 sm:p-4">
      <div className="eyebrow truncate">{label}</div>
      <div
        className={cn(
          'mt-1 truncate text-xl font-bold tabular-nums sm:text-2xl',
          tone === 'lime' && 'text-lime-text',
          tone === 'good' && 'text-success-text',
          tone === 'bad' && 'text-destructive-text',
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</div>}
    </div>
  )
}

export function Badge({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'primary' | 'lime' | 'warn' | 'bad' }) {
  return (
    <span
      className={cn(
        // Wraps when its text is longer than the container (rounded-[10px] = a pill on one line, a soft box on two).
        'inline-flex max-w-full items-center gap-1 rounded-[10px] px-2 py-0.5 text-left text-xs font-semibold break-words',
        tone === 'default' && 'bg-surface-3 text-muted-foreground',
        tone === 'primary' && 'bg-primary/15 text-primary-text',
        tone === 'lime' && 'bg-lime/15 text-lime-text',
        tone === 'warn' && 'bg-warning/15 text-warning-text',
        tone === 'bad' && 'bg-destructive/15 text-destructive-text',
      )}
    >
      {children}
    </span>
  )
}

export function Empty({ icon, title, children, action }: { icon: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-border-strong px-6 py-10 text-center">
      <div className="text-4xl" aria-hidden>{icon}</div>
      <div className="mt-3 font-semibold">{title}</div>
      {children && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

/** Number field with − / + buttons; 16px text so phones don't zoom. */
export function Stepper({
  label, value, onChange, step = 1, min = 0, max = 1_000_000, suffix, hint,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  step?: number
  min?: number
  max?: number
  suffix?: string
  hint?: ReactNode
}) {
  const id = useId()
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v))))
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted-foreground">{label}</label>
      <div className="flex h-11 items-stretch overflow-hidden rounded-lg border border-input bg-surface-1 focus-within:ring-2 focus-within:ring-ring">
        <button type="button" aria-label={`${label}: меньше`} onClick={() => set(value - step)}
          className="w-10 shrink-0 text-lg text-muted-foreground hover:bg-surface-2 hover:text-foreground active:bg-surface-3">−</button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          value={Number.isFinite(value) ? value : 0}
          min={min}
          max={max}
          onChange={(e) => set(Number(e.target.value || 0))}
          className="w-full min-w-0 bg-transparent text-center text-base font-semibold tabular-nums outline-none"
        />
        {suffix && <span className="flex items-center pr-1 text-sm text-muted-foreground">{suffix}</span>}
        <button type="button" aria-label={`${label}: больше`} onClick={() => set(value + step)}
          className="w-10 shrink-0 text-lg text-muted-foreground hover:bg-surface-2 hover:text-foreground active:bg-surface-3">+</button>
      </div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  )
}

/** Modal: bottom sheet on phones, centered dialog on desktop. Esc and backdrop close it. */
export function Sheet({
  open, onClose, title, children, footer, wide,
}: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose })
  // Runs only when the sheet opens or closes, so re-renders never steal focus.
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      prev?.focus()
    }
  }, [open])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div className="animate-fade absolute inset-0 bg-overlay backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          'animate-sheet relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl border border-border bg-popover shadow-xl outline-none sm:rounded-2xl',
          wide ? 'sm:max-w-3xl' : 'sm:max-w-lg',
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Закрыть"
            className="-mr-2 grid h-10 w-10 place-items-center rounded-lg text-xl text-muted-foreground hover:bg-surface-2 hover:text-foreground">×</button>
        </div>
        <div className="overflow-y-auto px-4 py-4 sm:px-6">{children}</div>
        {footer && <div className="border-t border-border px-4 py-3 pb-safe sm:px-6">{footer}</div>}
      </div>
    </div>
  )
}
