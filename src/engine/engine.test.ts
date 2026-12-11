import { describe, expect, it } from 'vitest'
import { PRODUCT, PRODUCTS, START_CASH } from './data'
import { initialModel, learn, optimalPrice, adaptSafety } from './model'
import {
  buyModule, defaultPlan, newGame, openStore, resetModel, runDay, weatherFor, type GameState,
} from './sim'
import { deserialize, serialize } from './storage'

/** Plays `days` days on autopilot (model orders) and returns every report. */
function play(seed: number, days: number, setup?: (s: GameState) => GameState) {
  let s = newGame(seed)
  s = { ...s, cash: 10_000_000 } // money is not the point of these tests
  if (setup) s = setup(s)
  const reports = []
  for (let i = 0; i < days; i++) {
    const r = runDay({ ...s, status: 'playing' }, defaultPlan(s)) // big test cash would "win" instantly
    s = r.state
    reports.push(r.report)
  }
  return { state: s, reports }
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

describe('demand model', () => {
  it('forecast error falls as the model learns (averaged over 5 seeds)', () => {
    const early: number[] = []
    const late: number[] = []
    for (const seed of [1, 2, 3, 4, 5]) {
      const { reports } = play(seed, 60, (s) => buyModule(s, 'autoOrder'))
      early.push(mean(reports.slice(0, 7).map((r) => r.wape)))
      late.push(mean(reports.slice(-14).map((r) => r.wape)))
    }
    // ~0.15 is the noise floor: daily sales are random even with a perfect model.
    expect(mean(late)).toBeLessThan(mean(early) * 0.8)
    expect(mean(late)).toBeLessThan(0.21)
  })

  it('learns that ice cream sells more in the heat than in the cold', () => {
    const { state } = play(7, 80, (s) => buyModule(s, 'autoOrder'))
    const m = state.model.products.icecream
    expect(m.weather.hot).toBeGreaterThan(m.weather.cold * 3)
  })

  it('does not lower the forecast on a sold-out day (censored demand)', () => {
    const model = initialModel()
    const ctx = { weather: 'sunny' as const, weekend: false, traffic: 1 }
    const r = learn(model, { id: 'water', price: 60, sold: 5, stockout: true }, ctx)
    expect(r.skipped).toBe('censored')
    expect(r.model.base).toBe(model.products.water.base)
  })

  it('a learning rate of 0 freezes the model', () => {
    const model = { ...initialModel(), learningRate: 0 }
    const r = learn(model, { id: 'water', price: 60, sold: 90, stockout: false }, { weather: 'hot', weekend: false, traffic: 1 })
    expect(r.skipped).toBe('frozen')
  })

  it('higher price than expected sales → lower learned elasticity', () => {
    const model = initialModel()
    const ctx = { weather: 'sunny' as const, weekend: false, traffic: 1 }
    const r = learn(model, { id: 'coffee', price: 200, sold: 40, stockout: false }, ctx)
    expect(r.model.elasticity).toBeLessThan(1)
  })

  it('optimal price stays in the shelf range', () => {
    for (const p of PRODUCTS) {
      for (const e of [0.5, 1, 1.2, 2, 4]) {
        const price = optimalPrice(p.id, e, p.unitCost)
        expect(price).toBeGreaterThanOrEqual(Math.floor(p.refPrice * 0.7 / 5) * 5)
        expect(price).toBeLessThanOrEqual(Math.ceil(p.refPrice * 1.6 / 5) * 5)
      }
    }
  })

  it('auto price stays near the usual price until elasticity has data', () => {
    const s = buyModule({ ...newGame(3), cash: 100_000 }, 'autoPrice')
    for (const p of PRODUCTS) {
      const price = defaultPlan(s).prices[p.id]
      expect(price).toBeGreaterThanOrEqual(p.refPrice * 0.88)
      expect(price).toBeLessThanOrEqual(p.refPrice * 1.12)
    }
  })

  it('with auto price on, forecast error still falls over 90 days', () => {
    const early: number[] = []
    const late: number[] = []
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { reports } = play(seed, 90, (s) => buyModule(buyModule(s, 'autoOrder'), 'autoPrice'))
      early.push(mean(reports.slice(0, 7).map((r) => r.wape)))
      late.push(mean(reports.slice(-14).map((r) => r.wape)))
    }
    expect(mean(late)).toBeLessThan(mean(early))
  })

  it('safety stock rises after a stockout and falls after spoilage', () => {
    expect(adaptSafety(0.15, 2, 0).safety).toBeCloseTo(0.2)
    expect(adaptSafety(0.15, 0, 4).safety).toBeCloseTo(0.1)
    expect(adaptSafety(0.15, 1, 1).safety).toBeCloseTo(0.15)
  })
})

describe('accounting', () => {
  it('cash moves exactly by the cash ledger entries', () => {
    let s = newGame(11)
    s = buyModule({ ...s, cash: 100_000 }, 'autoOrder')
    s = openStore(s, 'kiosk')
    const startCash = 100_000
    for (let i = 0; i < 20; i++) s = runDay(s, defaultPlan(s)).state
    const cashFlow = s.ledger.filter((e) => e.kind !== 'writeoff').reduce((a, e) => a + e.amount, 0)
    expect(s.cash).toBe(startCash + cashFlow)
  })

  it('daily profit = revenue − cost of goods − write-offs − rent − wages', () => {
    const { reports } = play(3, 15)
    for (const r of reports) {
      expect(r.profit).toBe(r.revenue - r.cogs - r.writeoff - r.rent - r.wages)
      const sold = r.products.reduce((n, p) => n + p.sold * p.price, 0)
      expect(sold).toBe(r.revenue)
    }
  })

  it('pastry left at closing is written off the same day', () => {
    let s = newGame(5)
    const plan = defaultPlan(s)
    plan.orders = { ...plan.orders, pastry: 500 }
    const { state, report } = runDay(s, plan)
    const pd = report.products.find((p) => p.id === 'pastry')!
    expect(pd.spoiled).toBe(500 - pd.sold)
    expect(state.inventory.pastry).toHaveLength(0)
    s = state
    expect(s.ledger.some((e) => e.kind === 'writeoff' && e.memo.startsWith('Выпечка'))).toBe(true)
  })

  it('never spends more than the cash on hand on stock', () => {
    const s = newGame(9)
    const plan = defaultPlan(s)
    plan.orders = { ...plan.orders, umbrella: 10_000 }
    const { report } = runDay(s, plan)
    expect(report.purchases).toBeLessThanOrEqual(START_CASH)
  })
})

describe('game', () => {
  it('the same seed gives the same weather and the same results', () => {
    expect(weatherFor(42, 10)).toBe(weatherFor(42, 10))
    const a = play(42, 10).state
    const b = play(42, 10).state
    expect(a.cash).toBe(b.cash)
  })

  it('five points including a supermarket win the game; five kiosks do not', () => {
    let s = { ...newGame(1), cash: 1_500_000 }
    for (let i = 0; i < 3; i++) s = openStore(s, 'kiosk')
    expect(s.status).toBe('playing')
    s = openStore(s, 'kiosk')
    expect(s.status).toBe('playing')
    s = openStore({ ...s, cash: 1_300_000 }, 'supermarket')
    expect(s.status).toBe('won')
  })

  it('reset model keeps money and stores', () => {
    const { state } = play(2, 10)
    const r = resetModel(state)
    expect(r.cash).toBe(state.cash)
    expect(r.model.products.water.base).toBe(initialModel().products.water.base)
  })

  it('state survives a save/load round trip, including non-perishable stock', () => {
    const { state } = play(4, 5)
    const back = deserialize(serialize(state))!
    expect(back.cash).toBe(state.cash)
    for (const p of PRODUCTS) {
      if (!Number.isFinite(PRODUCT[p.id].shelfLife)) {
        for (const b of back.inventory[p.id]) expect(b.expires).toBe(Infinity)
      }
    }
    expect(deserialize('{broken')).toBeNull()
  })
})
