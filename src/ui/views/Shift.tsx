import { useState } from 'react'
import { PRODUCTS, WEATHER_ICON, WEATHER_LABEL, WEEKDAYS, unitCostFor } from '../../engine/data'
import { forecastParts, PARAM_LABEL } from '../../engine/model'
import {
  dailyFixedCosts, dayContext, orderCost, usableStock, weekdayIndex, weatherFor,
} from '../../engine/sim'
import { Badge, Button, Card, Stepper } from '../kit'
import { cn, factor, int, money, percent } from '../format'
import type { Game } from '../useGame'

export function Shift({ game, onAutopilot }: { game: Game; onAutopilot: (days: number) => void }) {
  const { state, plan } = game
  const ctx = dayContext(state)
  const cost = orderCost(plan)
  const tooMuch = cost > state.cash
  const fixed = dailyFixedCosts(state)
  const tomorrow = weatherFor(state.seed, state.day + 1)
  const [introHidden, setIntroHidden] = useState(() => {
    try { return localStorage.getItem('k2c:intro') === '1' } catch { return false }
  })
  const hideIntro = () => {
    setIntroHidden(true)
    try { localStorage.setItem('k2c:intro', '1') } catch { /* ignore */ }
  }
  const expected = PRODUCTS.reduce((sum, p) => {
    const f = forecastParts(state.model.products[p.id], p.id, plan.prices[p.id], ctx).total
    const stock = usableStock(state.inventory[p.id], state.day) + plan.orders[p.id]
    return sum + Math.min(f, stock) * plan.prices[p.id]
  }, 0)

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <div className="space-y-4">
        {!introHidden && state.history.length === 0 && (
          <Card className="border-primary/40 bg-primary/5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">У вас один ларёк и 30 000 ₽. Цель — торговая сеть.</h2>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                  <li>Утром проверьте цены и закупку — приложение уже заполнило их по прогнозу.</li>
                  <li>Откройте смену: покупатели придут в зависимости от погоды, дня недели и цены.</li>
                  <li>После смены модель сравнит прогноз с продажами и поправит свои веса — это видно во вкладке «Модель».</li>
                  <li>Копите на автоматизацию и новые точки. Победа — 5 точек с супермаркетом или капитал 2 млн ₽.</li>
                </ol>
              </div>
              <button onClick={hideIntro} aria-label="Скрыть подсказку"
                className="-mr-2 -mt-2 grid h-10 w-10 shrink-0 place-items-center rounded-lg text-xl text-muted-foreground hover:bg-surface-2">×</button>
            </div>
          </Card>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="primary">{WEATHER_ICON[ctx.weather]} {WEATHER_LABEL[ctx.weather]}</Badge>
          <Badge>{WEEKDAYS[weekdayIndex(state.day)]}{ctx.weekend ? ' · выходной' : ''}</Badge>
          <Badge>Поток покупателей ×{factor(ctx.traffic).replace(/,00$/, '')}</Badge>
          <span className="text-xs text-muted-foreground">Завтра: {WEATHER_ICON[tomorrow]} {WEATHER_LABEL[tomorrow].toLowerCase()}</span>
        </div>

        <ul className="grid gap-3 xl:grid-cols-2">
          {PRODUCTS.map((p) => {
            const parts = forecastParts(state.model.products[p.id], p.id, plan.prices[p.id], ctx)
            const stock = usableStock(state.inventory[p.id], state.day)
            const qty = plan.orders[p.id]
            const unit = unitCostFor(p, qty)
            const expiring = state.inventory[p.id].filter((b) => b.expires === state.day).reduce((n, b) => n + b.qty, 0)
            const margin = plan.prices[p.id] > 0 ? 1 - unit / plan.prices[p.id] : 0
            return (
              <li key={p.id}>
                <Card className="h-full">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-surface-2 text-2xl" aria-hidden>{p.icon}</span>
                      <div className="min-w-0">
                        <div className="font-semibold">{p.name}</div>
                        <div className="text-xs text-muted-foreground">
                          На полке {int(stock)} шт
                          {expiring > 0 && <span className="text-warning-text"> · {expiring} шт истекают сегодня</span>}
                          {Number.isFinite(p.shelfLife) && expiring === 0 && <> · годен {p.shelfLife} {p.shelfLife === 1 ? 'день' : 'дня'}</>}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-muted-foreground">Прогноз</div>
                      <div className="text-lg font-bold tabular-nums text-lime-text">{int(parts.total)} шт</div>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground tabular-nums" title="Как модель получила прогноз">
                    {factor(parts.base)} база × {factor(parts.weather)} {PARAM_LABEL(`weather.${ctx.weather}`)}
                    {ctx.weekend && <> × {factor(parts.weekend)} выходные</>}
                    {' '}× {factor(parts.price)} цена{ctx.traffic !== 1 && <> × {factor(parts.traffic)} поток</>}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <Stepper
                      label="Цена"
                      value={plan.prices[p.id]}
                      step={5}
                      min={5}
                      max={p.refPrice * 3}
                      suffix="₽"
                      onChange={(v) => game.setPrice(p.id, v)}
                      hint={<span className={cn(margin < 0.2 && 'text-warning-text')}>Наценка {percent(margin)}</span>}
                    />
                    <Stepper
                      label="Закупить"
                      value={qty}
                      step={p.id === 'umbrella' ? 1 : 5}
                      suffix="шт"
                      onChange={(v) => game.setOrder(p.id, v)}
                      hint={<>{unit} ₽/шт · {money(qty * unit)}</>}
                    />
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      </div>

      <aside className="lg:sticky lg:top-20">
        <Card className="space-y-4">
          <div>
            <div className="eyebrow">День {state.day}</div>
            <h2 className="mt-1 text-xl font-semibold">Закупка и открытие смены</h2>
          </div>
          <dl className="space-y-2 text-sm">
            <Row label="В кассе" value={money(state.cash)} />
            <Row label="Закупка" value={`− ${money(cost)}`} bad={tooMuch} />
            <Row label="Аренда и зарплата вечером" value={`− ${money(fixed)}`} />
            <Row label="Ожидаемая выручка" value={`≈ ${money(expected)}`} />
          </dl>
          {tooMuch && (
            <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive-text">
              На закупку не хватает {money(cost - state.cash)}. Если открыть смену так, заказ уменьшится пропорционально.
            </p>
          )}
          <div className="flex flex-wrap gap-2 text-xs">
            {state.modules.autoOrder
              ? <Badge tone="lime">Автозакупка: прогноз + запас {percent(state.model.safety)}</Badge>
              : <Badge>Закупка «как вчера» · автозакупка во вкладке «Сеть»</Badge>}
            {state.modules.autoPrice && <Badge tone="lime">Автоцена</Badge>}
          </div>
          <Button variant="primary" size="lg" className="w-full" onClick={game.run} disabled={state.status !== 'playing'}>
            Открыть смену
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" onClick={() => onAutopilot(7)} disabled={state.status !== 'playing'}
              title="Сыграть 7 дней с предзаполненным планом">Автопилот × 7</Button>
            <Button size="sm" variant="ghost" onClick={game.resetPlan} disabled={!game.edited}>Вернуть план</Button>
          </div>
        </Card>
      </aside>
    </div>
  )
}

function Row({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('font-semibold tabular-nums', bad && 'text-destructive-text')}>{value}</dd>
    </div>
  )
}

