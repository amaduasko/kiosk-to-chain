import { useState } from 'react'
import type { LedgerKind } from '../../engine/sim'
import { capital } from '../../engine/sim'
import { LineChart } from '../charts'
import { Button, Card, Empty, SectionTitle, Stat } from '../kit'
import { cn, int, money, percent, signedMoney } from '../format'
import type { Game } from '../useGame'

const KIND_LABEL: Record<LedgerKind, string> = {
  revenue: 'Выручка', purchase: 'Закупка', rent: 'Аренда', wages: 'Зарплата',
  writeoff: 'Списание', capex: 'Открытие точки', module: 'Автоматизация',
}
const FILTERS: { id: 'all' | LedgerKind; label: string }[] = [
  { id: 'all', label: 'Все' }, { id: 'revenue', label: 'Выручка' }, { id: 'purchase', label: 'Закупки' },
  { id: 'writeoff', label: 'Списания' }, { id: 'capex', label: 'Инвестиции' },
]

export function Books({ game, goShift }: { game: Game; goShift: () => void }) {
  const { state } = game
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all')
  const [limit, setLimit] = useState(40)
  const h = state.history
  if (!h.length) {
    return (
      <Empty icon="📒" title="Пока нет операций"
        action={<Button variant="primary" onClick={goShift}>К первой смене</Button>}>
        Учёт заполнится сам: каждая закупка, продажа, аренда и списание попадают в журнал после смены.
      </Empty>
    )
  }
  const last7 = h.slice(-7)
  const rev7 = last7.reduce((n, r) => n + r.revenue, 0)
  const profit7 = last7.reduce((n, r) => n + r.profit, 0)
  const ledger = state.ledger.filter((e) =>
    filter === 'all' ? true : filter === 'capex' ? e.kind === 'capex' || e.kind === 'module' : e.kind === filter)
  const rows = [...ledger].reverse().slice(0, limit)

  const exportCsv = () => {
    const lines = ['day;kind;amount_rub;memo', ...state.ledger.map((e) => `${e.day};${e.kind};${e.amount};"${e.memo.replace(/"/g, '""')}"`)]
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `ledger-day-${state.day - 1}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Капитал" value={money(capital(state))} hint="касса + товар по себестоимости" tone="lime" />
        <Stat label="Выручка, 7 дней" value={money(rev7)} hint={`${last7.length} ${last7.length === 1 ? 'день' : 'дн.'}`} />
        <Stat label="Прибыль, 7 дней" value={signedMoney(profit7)} tone={profit7 >= 0 ? 'good' : 'bad'} hint={`маржа ${rev7 ? percent(profit7 / rev7) : '—'}`} />
        <Stat label="Списания, 7 дней" value={money(last7.reduce((n, r) => n + r.writeoff, 0))} hint="просроченный товар" />
      </div>

      <Card>
        <SectionTitle hint="Деньги в кассе на конец каждого дня и прибыль за день">Касса и прибыль</SectionTitle>
        <LineChart
          labels={h.map((r) => String(r.day))}
          format={(n) => `${int(n / 1000)}k`}
          series={[
            { name: 'Касса', color: 'var(--chart-1)', values: h.map((r) => r.cashEnd) },
            { name: 'Прибыль за день', color: 'var(--chart-2)', values: h.map((r) => r.profit) },
          ]}
        />
      </Card>

      <Card>
        <SectionTitle hint="Отчёт о прибылях и убытках, последние 14 дней">P&amp;L по дням</SectionTitle>
        <div>
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-2 pr-2 font-medium">День</th>
                <th className="px-2 py-2 text-right font-medium">Выручка</th>
                <th className="hidden px-2 py-2 text-right font-medium sm:table-cell">Себест.</th>
                <th className="px-2 py-2 text-right font-medium">Списания</th>
                <th className="hidden px-2 py-2 text-right font-medium sm:table-cell">Аренда + ЗП</th>
                <th className="py-2 pl-2 text-right font-medium">Прибыль</th>
              </tr>
            </thead>
            <tbody>
              {[...h].reverse().slice(0, 14).map((r) => (
                <tr key={r.day} className="border-t border-border">
                  <td className="py-2 pr-2">{r.day}</td>
                  <td className="px-2 py-2 text-right">{int(r.revenue)}</td>
                  <td className="hidden px-2 py-2 text-right text-muted-foreground sm:table-cell">{int(r.cogs)}</td>
                  <td className={cn('px-2 py-2 text-right', r.writeoff ? 'text-warning-text' : 'text-muted-foreground')}>{int(r.writeoff)}</td>
                  <td className="hidden px-2 py-2 text-right text-muted-foreground sm:table-cell">{int(r.rent + r.wages)}</td>
                  <td className={cn('py-2 pl-2 text-right font-semibold', r.profit >= 0 ? 'text-success-text' : 'text-destructive-text')}>{signedMoney(r.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <SectionTitle hint="Каждая операция с суммой. Списание не тратит деньги: товар уже оплачен, но это убыток."
          action={<Button size="sm" onClick={exportCsv}>Скачать CSV</Button>}>Журнал операций</SectionTitle>
        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Фильтр операций">
          {FILTERS.map((f) => (
            <button key={f.id} onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}
              className={cn('h-10 rounded-full border px-4 text-sm font-medium transition-colors',
                filter === f.id ? 'border-primary bg-primary/15 text-primary-text' : 'border-border text-muted-foreground hover:bg-surface-2')}>
              {f.label}
            </button>
          ))}
        </div>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Операций этого типа пока нет.</p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((e, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <div className="truncate">{e.memo}</div>
                  <div className="text-xs text-muted-foreground">День {e.day} · {KIND_LABEL[e.kind]}</div>
                </div>
                <div className={cn('shrink-0 font-semibold tabular-nums',
                  e.amount > 0 ? 'text-success-text' : e.kind === 'writeoff' ? 'text-warning-text' : 'text-foreground')}>
                  {signedMoney(e.amount)}
                </div>
              </li>
            ))}
          </ul>
        )}
        {ledger.length > limit && (
          <Button variant="ghost" className="mt-2 w-full" onClick={() => setLimit((l) => l + 60)}>Показать ещё</Button>
        )}
      </Card>
    </div>
  )
}
