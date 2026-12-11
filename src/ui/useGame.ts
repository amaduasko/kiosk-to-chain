import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ModuleId, ProductId, StoreKind } from '../engine/data'
import {
  buyModule, defaultPlan, newGame, openStore, resetModel, runDay, type DayReport, type GameState, type Plan,
} from '../engine/sim'
import { clear, load, save } from '../engine/storage'

export function useGame() {
  const [state, setState] = useState<GameState>(() => load() ?? newGame())
  const [edits, setEdits] = useState<{ day: number; plan: Plan } | null>(null)
  const [report, setReport] = useState<DayReport | null>(null)

  useEffect(() => save(state), [state])

  // The plan is prefilled every morning; the player's edits live until the day runs.
  const auto = useMemo(() => defaultPlan(state), [state])
  const plan = edits && edits.day === state.day ? edits.plan : auto

  const setPrice = useCallback((id: ProductId, v: number) =>
    setEdits({ day: state.day, plan: { ...plan, prices: { ...plan.prices, [id]: v } } }), [plan, state.day])
  const setOrder = useCallback((id: ProductId, v: number) =>
    setEdits({ day: state.day, plan: { ...plan, orders: { ...plan.orders, [id]: v } } }), [plan, state.day])
  const resetPlan = useCallback(() => setEdits(null), [])

  const run = useCallback(() => {
    const r = runDay(state, plan)
    setState(r.state)
    setEdits(null)
    setReport(r.report)
  }, [state, plan])

  /** Plays up to `days` days with the prefilled plan, stopping if the game ends. */
  const autopilot = useCallback((days: number) => {
    let s = state
    let last: DayReport | null = null
    for (let i = 0; i < days && s.status === 'playing'; i++) {
      const r = runDay(s, i === 0 ? plan : defaultPlan(s))
      s = r.state
      last = r.report
    }
    setState(s)
    setEdits(null)
    return last
  }, [state, plan])

  return {
    state,
    plan,
    edited: !!edits && edits.day === state.day,
    report,
    closeReport: () => setReport(null),
    setPrice,
    setOrder,
    resetPlan,
    run,
    autopilot,
    open: (k: StoreKind) => setState((s) => openStore(s, k)),
    buy: (m: ModuleId) => setState((s) => buyModule(s, m)),
    resetModel: () => setState((s) => resetModel(s)),
    setLearningRate: (lr: number) => setState((s) => ({ ...s, model: { ...s.model, learningRate: lr } })),
    restart: () => {
      clear()
      setEdits(null)
      setReport(null)
      setState(newGame(undefined, state.model.learningRate))
    },
  }
}

export type Game = ReturnType<typeof useGame>
