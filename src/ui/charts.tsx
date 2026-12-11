// Dependency-free SVG line chart. Scales to its container width.

import { useId } from 'react'

export interface Series {
  name: string
  color: string // a CSS variable, e.g. var(--chart-1)
  values: (number | null)[]
  dashed?: boolean
}

export function LineChart({
  series, labels, height = 180, format = (n: number) => String(Math.round(n)), zero = true,
}: {
  series: Series[]
  labels: string[]
  height?: number
  format?: (n: number) => string
  zero?: boolean
}) {
  const gid = useId()
  const W = 600
  const H = height
  const pad = { l: 8, r: 8, t: 12, b: 22 }
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null))
  if (!all.length) return null
  let lo = Math.min(...all, zero ? 0 : Infinity)
  let hi = Math.max(...all)
  if (hi === lo) { hi += 1; lo -= zero ? 0 : 1 }
  const n = labels.length
  const x = (i: number) => pad.l + (n <= 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (n - 1))
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b)
  const ticks = [hi, (hi + lo) / 2, lo]
  const step = Math.max(1, Math.ceil(n / 8))
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full overflow-visible" role="img"
        aria-label={series.map((s) => s.name).join(', ')}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeDasharray={i === 2 ? '' : '3 4'} />
            <text x={pad.l} y={y(t) - 4} fontSize="11" fill="var(--muted-foreground)">{format(t)}</text>
          </g>
        ))}
        {lo < 0 && hi > 0 && <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="var(--border-strong)" />}
        {series.map((s, si) => {
          const pts = s.values.map((v, i) => (v === null ? null : [x(i), y(v)] as const))
          const d = pts.reduce((acc, p, i) => {
            if (!p) return acc
            const prev = pts[i - 1]
            return acc + `${prev ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`
          }, '')
          const first = pts.find(Boolean)
          const last = [...pts].reverse().find(Boolean)
          return (
            <g key={s.name}>
              {si === 0 && !s.dashed && first && last && (
                <>
                  <defs>
                    <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0" stopColor={s.color} stopOpacity="0.25" />
                      <stop offset="1" stopColor={s.color} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d={`${d}L${last[0]},${H - pad.b}L${first[0]},${H - pad.b}Z`} fill={`url(#${gid})`} />
                </>
              )}
              <path d={d} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"
                strokeDasharray={s.dashed ? '6 5' : undefined} />
              {n <= 40 && pts.map((p, i) => p && <circle key={i} cx={p[0]} cy={p[1]} r="2.5" fill={s.color} />)}
            </g>
          )
        })}
        {labels.map((l, i) => i % step === 0 || i === n - 1 ? (
          <text key={i} x={x(i)} y={H - 4} fontSize="11" textAnchor="middle" fill="var(--muted-foreground)">{l}</text>
        ) : null)}
      </svg>
      {series.length > 1 && (
        <figcaption className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  )
}

/** Horizontal bar comparing sold vs forecast vs demand for one product. */
export function SoldBar({ sold, forecast, demand, max }: { sold: number; forecast: number; demand: number; max: number }) {
  const w = (v: number) => `${Math.min(100, (v / Math.max(max, 1)) * 100)}%`
  return (
    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-surface-3" aria-hidden>
      {demand > sold && <div className="absolute inset-y-0 left-0 rounded-full bg-warning/35" style={{ width: w(demand) }} />}
      <div className="absolute inset-y-0 left-0 rounded-full bg-chart-1" style={{ width: w(sold) }} />
      <div className="absolute inset-y-[-2px] w-0.5 bg-lime" style={{ left: w(forecast) }} />
    </div>
  )
}
