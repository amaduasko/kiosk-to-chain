import { useEffect, useState } from 'react'
import { WEATHER_ICON, WEEKDAYS } from './engine/data'
import { capital, weekdayIndex, weatherFor } from './engine/sim'
import { Button, Sheet } from './ui/kit'
import { cn, money, percent, plural, signedMoney } from './ui/format'
import { useGame } from './ui/useGame'
import { Shift } from './ui/views/Shift'
import { Report } from './ui/views/Report'
import { Books } from './ui/views/Books'
import { Model } from './ui/views/Model'
import { Chain } from './ui/views/Chain'

const TABS = [
  { id: 'shift', label: 'Смена', icon: '🏪' },
  { id: 'books', label: 'Учёт', icon: '📒' },
  { id: 'model', label: 'Модель', icon: '🧠' },
  { id: 'chain', label: 'Сеть', icon: '🗺️' },
] as const
type Tab = (typeof TABS)[number]['id']

const tabFromHash = (): Tab => {
  const h = location.hash.slice(1)
  return (TABS.find((t) => t.id === h)?.id ?? 'shift') as Tab
}

interface AutopilotRun { from: number; cashBefore: number }

export default function App() {
  const game = useGame()
  const { state } = game
  const [tab, setTab] = useState<Tab>(tabFromHash)
  const [run, setRun] = useState<AutopilotRun | null>(null)
  const [endSeen, setEndSeen] = useState(false)

  useEffect(() => {
    const on = () => setTab(tabFromHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  useEffect(() => { window.scrollTo({ top: 0 }) }, [tab])
  useEffect(() => {
    if (!run) return
    const t = setTimeout(() => setRun(null), 7000)
    return () => clearTimeout(t)
  }, [run])
  useEffect(() => { if (state.status === 'playing') setEndSeen(false) }, [state.status])

  const go = (t: Tab) => { location.hash = t; setTab(t) }

  const autopilot = (days: number) => {
    setRun({ from: state.history.length, cashBefore: state.cash })
    game.autopilot(days)
  }

  const played = run ? state.history.slice(run.from) : []
  const toast = run && played.length > 0 && (() => {
    const profit = played.reduce((n, r) => n + r.profit, 0)
    const err = played.reduce((n, r) => n + r.wape, 0) / played.length
    return `Автопилот: ${played.length} ${plural(played.length, 'день', 'дня', 'дней')}, прибыль ${signedMoney(profit)}, касса ${money(run.cashBefore)} → ${money(state.cash)}, средняя ошибка прогноза ${percent(err)}.`
  })()

  const today = weatherFor(state.seed, state.day)
  const ended = state.status !== 'playing'

  return (
    <div className="min-h-dvh pb-24 sm:pb-10">
      <header className="glass sticky top-0 z-40 border-b border-border pt-safe">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <a href="#shift" className="-ml-1 flex h-11 min-w-11 shrink-0 items-center gap-2 rounded-lg px-1 font-bold" aria-label="Ларёк → Сеть, к смене">
            <img src="./icon.svg" alt="" className="h-8 w-8 rounded-lg" />
            <span className="hidden md:inline">Ларёк → Сеть</span>
          </a>
          <nav className="ml-2 hidden gap-1 sm:flex" aria-label="Разделы">
            {TABS.map((t) => (
              <a key={t.id} href={`#${t.id}`} aria-current={tab === t.id ? 'page' : undefined}
                className={cn('flex h-10 items-center rounded-lg px-3 text-sm font-medium transition-colors',
                  tab === t.id ? 'bg-surface-2 text-foreground' : 'text-muted-foreground hover:text-foreground')}>
                {t.label}
              </a>
            ))}
          </nav>
          <div className="ml-auto min-w-0 text-right">
            <div className="text-xs text-muted-foreground">День {state.day} · {WEEKDAYS[weekdayIndex(state.day)]} {WEATHER_ICON[today]}</div>
            <div className={cn('truncate text-lg font-bold tabular-nums', state.cash < 0 ? 'text-destructive-text' : 'text-lime-text')}>{money(state.cash)}</div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-5 sm:px-6 sm:pt-8">
        <h1 className="sr-only">Ларёк → Сеть: {TABS.find((t) => t.id === tab)!.label}</h1>
        {state.cash < 0 && state.status === 'playing' && (
          <p className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive-text">
            Кассовый разрыв: {money(state.cash)}. Ниже {money(-20000)} — банкротство. Снизьте закупку или поднимите цены.
          </p>
        )}
        {tab === 'shift' && <Shift game={game} onAutopilot={autopilot} />}
        {tab === 'books' && <Books game={game} goShift={() => go('shift')} />}
        {tab === 'model' && <Model game={game} />}
        {tab === 'chain' && <Chain game={game} />}
      </main>

      <nav className="glass fixed inset-x-0 bottom-0 z-40 border-t border-border pb-safe sm:hidden" aria-label="Разделы">
        <div className="grid grid-cols-4">
          {TABS.map((t) => (
            <a key={t.id} href={`#${t.id}`} aria-current={tab === t.id ? 'page' : undefined}
              className={cn('flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-medium',
                tab === t.id ? 'text-primary-text' : 'text-muted-foreground')}>
              <span className="text-xl" aria-hidden>{t.icon}</span>
              {t.label}
            </a>
          ))}
        </div>
      </nav>

      {toast && (
        <div role="status" className="animate-sheet fixed inset-x-4 bottom-20 z-50 mx-auto max-w-md rounded-xl border border-border bg-popover px-4 py-3 text-sm shadow-xl sm:bottom-6">
          {toast}
        </div>
      )}

      <Report report={game.report} onClose={game.closeReport} />

      <Sheet open={ended && !endSeen && !game.report} onClose={() => setEndSeen(true)}
        title={state.status === 'won' ? 'Победа: у вас торговая сеть' : 'Банкротство'}
        footer={
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => { setEndSeen(true); go('model') }}>Посмотреть модель</Button>
            <Button variant="primary" className="flex-1" onClick={() => { game.restart(); setEndSeen(true); go('shift') }}>Новая игра</Button>
          </div>
        }>
        <p className="text-sm text-muted-foreground">
          {state.status === 'won'
            ? `За ${state.day - 1} ${plural(state.day - 1, 'день', 'дня', 'дней')} ларёк вырос в сеть: ${state.stores.length} ${plural(state.stores.length, 'точка', 'точки', 'точек')}, капитал ${money(capital(state))}.`
            : `Касса ушла ниже −20 000 ₽ на ${state.day - 1}-й день. Обычно помогает меньше закупать скоропортящийся товар и не открывать точки без запаса денег.`}
        </p>
      </Sheet>
    </div>
  )
}
