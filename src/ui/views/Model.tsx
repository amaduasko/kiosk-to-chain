import { useState } from 'react'
import { PRODUCTS, PRODUCT, WEATHERS } from '../../engine/data'
import { initialModel, PARAM_LABEL, type ProductModel } from '../../engine/model'
import { STORAGE_KEY, serialize } from '../../engine/storage'
import { LineChart } from '../charts'
import { Badge, Button, Card, Empty, SectionTitle, Sheet } from '../kit'
import { cn, factor, percent } from '../format'
import type { Game } from '../useGame'

const PRIOR = initialModel()

type Col = { key: string; label: string; get: (m: ProductModel) => number; n: (m: ProductModel) => number }
const COLS: Col[] = [
  { key: 'base', label: 'База, шт', get: (m) => m.base, n: (m) => m.obs.total },
  ...WEATHERS.map((w) => ({
    key: w, label: PARAM_LABEL(`weather.${w}`), get: (m: ProductModel) => m.weather[w], n: (m: ProductModel) => m.obs.weather[w],
  })),
  { key: 'weekend', label: 'выходные', get: (m) => m.weekend, n: (m) => m.obs.weekend },
  { key: 'elasticity', label: 'эластичн.', get: (m) => m.elasticity, n: (m) => m.obs.priced },
]

const rolling = (xs: number[], k: number) =>
  xs.map((_, i) => {
    const w = xs.slice(Math.max(0, i - k + 1), i + 1)
    return w.reduce((a, b) => a + b, 0) / w.length
  })

export function Model({ game }: { game: Game }) {
  const { state } = game
  const [confirm, setConfirm] = useState(false)
  const h = state.history
  const wape = h.map((r) => r.wape * 100)
  const first7 = h.slice(0, 7).reduce((a, r) => a + r.wape, 0) / Math.max(1, Math.min(7, h.length))
  const last7 = h.slice(-7).reduce((a, r) => a + r.wape, 0) / Math.max(1, Math.min(7, h.length))
  const log = [...state.adaptLog].reverse().slice(0, 40)

  const exportJson = () => {
    const blob = new Blob([serialize(state)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `kiosk-to-chain-state-day-${state.day}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle hint="Модель не знает настоящий рынок. Она видит только цены, продажи и пустые полки — и подстраивает веса после каждой смены.">
          Как считается прогноз
        </SectionTitle>
        <p className="rounded-lg bg-surface-2 px-3 py-3 font-mono text-sm leading-relaxed">
          прогноз = база × погода × выходные × (цена ÷ обычная цена)<sup>−эластичность</sup> × поток
        </p>
        <ul className="mt-3 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          <li><b className="text-foreground">Сигнал:</b> ошибка = ln(продано) − ln(прогноз).</li>
          <li><b className="text-foreground">Правило:</b> вес × e<sup>скорость × ошибка</sup>; база — с половинной скоростью.</li>
          <li><b className="text-foreground">Пустая полка:</b> спрос был не меньше продаж. Если прогноз и так выше — шаг пропускается.</li>
          <li><b className="text-foreground">Эластичность</b> учится только в дни, когда цена отличалась от обычной.</li>
        </ul>
      </Card>

      {h.length === 0 ? (
        <Empty icon="🧠" title="Модель ещё не видела ни одной смены">
          Сейчас у неё начальные веса «на глазок»: погода и выходные ×1,00, эластичность 1,00. После первой смены здесь появятся изменения.
        </Empty>
      ) : (
        <Card>
          <SectionTitle hint="Доля ошибки прогноза от продаж. Ниже — лучше. Около 15% — шум: даже идеальная модель не угадает случайность.">
            Точность прогноза
          </SectionTitle>
          <div className="mb-3 flex flex-wrap gap-2">
            <Badge>Первые 7 дней: {percent(first7)}</Badge>
            <Badge tone={last7 < first7 ? 'lime' : 'warn'}>Последние 7 дней: {percent(last7)}</Badge>
          </div>
          <LineChart
            labels={h.map((r) => String(r.day))}
            format={(n) => `${Math.round(n)}%`}
            series={[
              { name: 'Ошибка за день', color: 'var(--chart-3)', values: wape },
              { name: 'Среднее за 7 дней', color: 'var(--chart-2)', values: rolling(wape, 7) },
            ]}
          />
        </Card>
      )}

      <Card>
        <SectionTitle hint="Текущее значение и изменение от начального. В скобках — сколько дней было для обучения этого веса.">
          Веса модели
        </SectionTitle>
        <div className="hidden md:block">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-2 pr-2 font-medium">Товар</th>
                {COLS.map((c) => <th key={c.key} className="px-2 py-2 text-right font-medium">{c.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {PRODUCTS.map((p) => {
                const m = state.model.products[p.id]
                const m0 = PRIOR.products[p.id]
                return (
                  <tr key={p.id} className="border-t border-border">
                    <td className="py-2 pr-2 whitespace-nowrap">{p.icon} {p.name}</td>
                    {COLS.map((c) => {
                      const v = c.get(m)
                      const d = v / c.get(m0) - 1
                      return (
                        <td key={c.key} className="px-2 py-2 text-right"><Weight v={v} d={d} n={c.n(m)} /></td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <ul className="space-y-3 md:hidden">
          {PRODUCTS.map((p) => {
            const m = state.model.products[p.id]
            const m0 = PRIOR.products[p.id]
            return (
              <li key={p.id} className="rounded-lg bg-surface-2 p-3">
                <div className="font-medium">{p.icon} {p.name}</div>
                <dl className="mt-2 grid grid-cols-4 gap-x-2 gap-y-2 text-sm tabular-nums">
                  {COLS.map((c) => (
                    <div key={c.key} className="min-w-0">
                      <dt className="truncate text-xs text-muted-foreground">{c.label}</dt>
                      <dd><Weight v={c.get(m)} d={c.get(m) / c.get(m0) - 1} n={c.n(m)} left /></dd>
                    </div>
                  ))}
                </dl>
              </li>
            )
          })}
        </ul>
      </Card>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <Card>
          <SectionTitle hint="Какие данные изменили поведение системы — по дням, новые сверху.">Журнал обучения</SectionTitle>
          {log.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Записи появятся после первой смены.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {log.map((a, i) => (
                <li key={i} className={cn('rounded-lg px-3 py-2', a.skipped ? 'bg-warning/10' : 'bg-surface-2')}>
                  <div className="flex items-start gap-2">
                    <Badge>д. {a.day}</Badge>
                    <span className="min-w-0">{a.subject in PRODUCT ? '' : '⚙️ '}{a.text}</span>
                  </div>
                  {a.changes && a.changes.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 pl-1 text-xs tabular-nums text-muted-foreground">
                      {a.changes.map((c) => (
                        <span key={c.param}>{PARAM_LABEL(c.param)} {factor(c.from)} → <b className="text-foreground">{factor(c.to)}</b></span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="space-y-5">
          <SectionTitle>Настройки адаптации</SectionTitle>
          <div>
            <label htmlFor="lr" className="flex items-baseline justify-between text-sm font-medium">
              Скорость обучения <span className="tabular-nums text-primary-text">{factor(state.model.learningRate)}</span>
            </label>
            <input id="lr" type="range" min={0} max={0.6} step={0.05} value={state.model.learningRate}
              onChange={(e) => game.setLearningRate(Number(e.target.value))}
              className="mt-2 h-10 w-full accent-[var(--primary)]" />
            <p className="text-xs text-muted-foreground">0 — модель заморожена. 0,3 — по умолчанию. Выше — быстрее реагирует, но сильнее шумит.</p>
          </div>
          <div className="text-sm">
            <div className="flex items-baseline justify-between font-medium">
              Страховой запас <span className="tabular-nums text-primary-text">{percent(state.model.safety)}</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Правило автозакупки: товар закончился → +5 п.п.; товар списан → −5 п.п. Пределы 0–60%.
              {!state.modules.autoOrder && ' Работает после покупки модуля «Автозакупка».'}
            </p>
          </div>
          <div className="text-xs text-muted-foreground">
            Состояние хранится в браузере: localStorage, ключ <code className="rounded bg-surface-2 px-1">{STORAGE_KEY}</code>.
          </div>
          <div className="grid gap-2">
            <Button onClick={exportJson}>Скачать состояние (JSON)</Button>
            <Button variant="danger" onClick={() => setConfirm(true)}>Сбросить модель…</Button>
          </div>
        </Card>
      </div>

      <Sheet open={confirm} onClose={() => setConfirm(false)} title="Сбросить модель?"
        footer={
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => setConfirm(false)}>Отмена</Button>
            <Button variant="danger" className="flex-1" onClick={() => { game.resetModel(); setConfirm(false) }}>Сбросить модель</Button>
          </div>
        }>
        <p className="text-sm text-muted-foreground">
          Все выученные веса и страховой запас вернутся к начальным. Деньги, точки, товар и журнал учёта останутся.
          Удобно, чтобы снова увидеть, как модель учится с нуля.
        </p>
      </Sheet>
    </div>
  )
}

function Weight({ v, d, n, left }: { v: number; d: number; n: number; left?: boolean }) {
  const flat = Math.abs(d) < 0.01
  return (
    <div className={left ? 'text-left' : 'text-right'}>
      <div className="font-semibold">{factor(v)}</div>
      <div className={cn('text-xs', flat ? 'text-muted-foreground' : d > 0 ? 'text-success-text' : 'text-destructive-text')}>
        {flat ? '—' : `${d > 0 ? '▲' : '▼'}${Math.abs(Math.round(d * 100))}%`}
        <span className="text-muted-foreground"> ({n})</span>
      </div>
    </div>
  )
}
