import { useState } from 'react'
import { GOAL_CAPITAL, GOAL_STORES, MODULES, STORE_KIND, STORE_KINDS } from '../../engine/data'
import { capital, dailyFixedCosts, traffic } from '../../engine/sim'
import { Badge, Button, Card, SectionTitle, Sheet } from '../kit'
import { cn, factor, money, plural } from '../format'
import type { Game } from '../useGame'

export function Chain({ game }: { game: Game }) {
  const { state } = game
  const [confirmRestart, setConfirmRestart] = useState(false)
  const hasSuper = state.stores.some((s) => s.kind === 'supermarket')
  const cap = capital(state)
  const playing = state.status === 'playing'

  return (
    <div className="space-y-6">
      <Card>
        <SectionTitle hint="Любое из двух условий">Цель</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <Progress label={`Сеть: ${GOAL_STORES} точек, одна из них — супермаркет`}
            value={Math.min(state.stores.length, GOAL_STORES) / GOAL_STORES * (hasSuper ? 1 : 0.8)}
            text={`${state.stores.length} ${plural(state.stores.length, 'точка', 'точки', 'точек')}${hasSuper ? ' · есть супермаркет' : ' · супермаркета нет'}`} />
          <Progress label={`Капитал ${money(GOAL_CAPITAL)}`} value={Math.max(0, cap) / GOAL_CAPITAL} text={money(cap)} />
        </div>
      </Card>

      <section>
        <SectionTitle hint={`Поток ×${factor(traffic(state)).replace(/,00$/, '')} · аренда и зарплата ${money(dailyFixedCosts(state))} в день`}>
          Ваши точки
        </SectionTitle>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {state.stores.map((s) => (
            <li key={s.id} className="rounded-xl border border-border bg-card p-3">
              <div className="text-2xl" aria-hidden>{STORE_KIND[s.kind].icon}</div>
              <div className="mt-1 font-semibold">{STORE_KIND[s.kind].label} №{s.id}</div>
              <div className="text-xs text-muted-foreground">с {s.openedDay}-го дня</div>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <SectionTitle hint="Новая точка увеличивает поток покупателей. Товар общий — со склада сети.">Открыть точку</SectionTitle>
        <div className="grid gap-3 md:grid-cols-3">
          {STORE_KINDS.map((k) => {
            const short = k.openCost - state.cash
            return (
              <Card key={k.kind} className="flex flex-col">
                <div className="flex items-center gap-3">
                  <span className="text-3xl" aria-hidden>{k.icon}</span>
                  <div>
                    <div className="font-semibold">{k.label}</div>
                    <div className="text-sm tabular-nums text-muted-foreground">{money(k.openCost)}</div>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-1 text-sm tabular-nums">
                  <dt className="text-muted-foreground">Поток</dt><dd className="text-right">×{factor(k.traffic).replace(/,00$/, '')}</dd>
                  <dt className="text-muted-foreground">Расходы в день</dt><dd className="text-right">{money(k.rent + k.wages)}</dd>
                </dl>
                <div className="mt-auto pt-4">
                  <Button className="w-full" disabled={!playing || short > 0} onClick={() => game.open(k.kind)}>
                    {short > 0 ? `Не хватает ${money(short)}` : `Открыть ${k.label.toLowerCase()}`}
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      </section>

      <section>
        <SectionTitle hint="Покупаются один раз. Работают каждое утро сами.">Автоматизация</SectionTitle>
        <div className="grid gap-3 md:grid-cols-2">
          {MODULES.map((m) => {
            const owned = state.modules[m.id]
            const short = m.cost - state.cash
            return (
              <Card key={m.id} className={cn('flex flex-col', owned && 'border-lime/40')}>
                <div className="flex items-start justify-between gap-3">
                  <div className="font-semibold">{m.label}</div>
                  {owned ? <Badge tone="lime">Работает</Badge> : <Badge>{money(m.cost)}</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{m.description}</p>
                {!owned && (
                  <div className="mt-auto pt-4">
                    <Button className="w-full" disabled={!playing || short > 0} onClick={() => game.buy(m.id)}>
                      {short > 0 ? `Не хватает ${money(short)}` : `Внедрить за ${money(m.cost)}`}
                    </Button>
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      </section>

      <div className="flex justify-end">
        <Button variant="danger" onClick={() => setConfirmRestart(true)}>Начать новую игру…</Button>
      </div>
      <Sheet open={confirmRestart} onClose={() => setConfirmRestart(false)} title="Начать новую игру?"
        footer={
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => setConfirmRestart(false)}>Отмена</Button>
            <Button variant="danger" className="flex-1" onClick={() => { game.restart(); setConfirmRestart(false) }}>Удалить и начать</Button>
          </div>
        }>
        <p className="text-sm text-muted-foreground">
          Текущая игра (день {state.day}, {money(state.cash)} в кассе, {state.stores.length} {plural(state.stores.length, 'точка', 'точки', 'точек')}) и
          обученная модель будут удалены из браузера. Погода в новой игре будет другой.
        </p>
      </Sheet>
    </div>
  )
}

function Progress({ label, value, text }: { label: string; value: number; text: string }) {
  const v = Math.min(1, Math.max(0, value))
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label={label}
        aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
        <div className={cn('h-full rounded-full', v >= 1 ? 'bg-lime' : 'bg-primary')} style={{ width: `${v * 100}%` }} />
      </div>
      <div className="mt-1 text-xs tabular-nums text-muted-foreground">{text}</div>
    </div>
  )
}
