// The game loop: morning plan → day simulation → accounting → learning.
// Every function here is pure: it takes a state and returns a new one.

import {
  BANKRUPTCY_LIMIT, GOAL_CAPITAL, GOAL_STORES, MODULES, PRODUCT, PRODUCTS, START_CASH, STORE_KIND,
  WEATHERS, unitCostFor, type ModuleId, type ProductId, type StoreKind, type Weather,
} from './data'
import {
  adaptSafety, forecast, initialModel, learn, optimalPrice, type DayContext, type ModelState,
  type ParamChange,
} from './model'
import { gaussian, poisson, rngFor } from './rng'

export interface Batch { qty: number; expires: number; unitCost: number }
export interface Store { id: number; kind: StoreKind; openedDay: number }

export type LedgerKind = 'revenue' | 'purchase' | 'rent' | 'wages' | 'writeoff' | 'capex' | 'module'
export interface LedgerEntry {
  day: number
  kind: LedgerKind
  /** Signed ₽. Write-offs are negative but move no cash (the stock was already paid for). */
  amount: number
  memo: string
}

export interface ProductDay {
  id: ProductId
  price: number
  ordered: number
  available: number
  demand: number
  sold: number
  forecast: number
  spoiled: number
  stockout: boolean
}

export interface DayReport {
  day: number
  weather: Weather
  weekend: boolean
  traffic: number
  revenue: number
  cogs: number
  purchases: number
  writeoff: number
  rent: number
  wages: number
  profit: number
  cashStart: number
  cashEnd: number
  products: ProductDay[]
  /** Weighted absolute forecast error, |sold − forecast| / sold over all products. */
  wape: number
  adaptations: AdaptEntry[]
}

export interface AdaptEntry {
  day: number
  subject: ProductId | 'safety' | 'price'
  text: string
  changes?: ParamChange[]
  skipped?: 'censored' | 'frozen'
}

export type Status = 'playing' | 'won' | 'bankrupt'

export interface GameState {
  version: 1
  seed: number
  day: number
  cash: number
  stores: Store[]
  inventory: Record<ProductId, Batch[]>
  prices: Record<ProductId, number>
  modules: Record<ModuleId, boolean>
  model: ModelState
  ledger: LedgerEntry[]
  history: DayReport[]
  adaptLog: AdaptEntry[]
  status: Status
}

export interface Plan {
  prices: Record<ProductId, number>
  orders: Record<ProductId, number>
}

const byProduct = <T,>(f: (id: ProductId) => T) =>
  Object.fromEntries(PRODUCTS.map((p) => [p.id, f(p.id)])) as Record<ProductId, T>

export function newGame(seed = Math.floor(Math.random() * 1e9), learningRate?: number): GameState {
  return {
    version: 1,
    seed,
    day: 1,
    cash: START_CASH,
    stores: [{ id: 1, kind: 'kiosk', openedDay: 1 }],
    inventory: byProduct(() => []),
    prices: byProduct((id) => PRODUCT[id].refPrice),
    modules: { autoOrder: false, autoPrice: false },
    model: initialModel(learningRate),
    ledger: [],
    history: [],
    adaptLog: [],
    status: 'playing',
  }
}

// ── Calendar and weather ───────────────────────────────────────────────

export const isWeekend = (day: number) => (day - 1) % 7 >= 5
export const weekdayIndex = (day: number) => (day - 1) % 7

/** Weather tends to persist: 50% chance to keep yesterday's, else a weighted draw. */
export function weatherFor(seed: number, day: number): Weather {
  const weights: Record<Weather, number> = { sunny: 0.35, hot: 0.2, rain: 0.25, cold: 0.2 }
  let w: Weather = 'sunny'
  for (let d = 1; d <= day; d++) {
    const r = rngFor(seed, d, 1)
    if (d > 1 && r() < 0.5) continue
    let x = r()
    for (const k of WEATHERS) {
      x -= weights[k]
      if (x <= 0) { w = k; break }
    }
  }
  return w
}

export const traffic = (s: GameState) => s.stores.reduce((t, st) => t + STORE_KIND[st.kind].traffic, 0)

export function dayContext(s: GameState, day = s.day): DayContext {
  return { weather: weatherFor(s.seed, day), weekend: isWeekend(day), traffic: traffic(s) }
}

// ── Stock helpers ──────────────────────────────────────────────────────

/** Units that can still be sold on `day`. */
export const usableStock = (batches: Batch[], day: number) =>
  batches.filter((b) => b.expires >= day).reduce((n, b) => n + b.qty, 0)

export const stockValue = (s: GameState) =>
  PRODUCTS.reduce((v, p) => v + s.inventory[p.id].reduce((x, b) => x + b.qty * b.unitCost, 0), 0)

export const capital = (s: GameState) => s.cash + stockValue(s)

export const dailyFixedCosts = (s: GameState) =>
  s.stores.reduce((c, st) => c + STORE_KIND[st.kind].rent + STORE_KIND[st.kind].wages, 0)

// ── Morning: prices and recommended orders ─────────────────────────────

/**
 * Auto price. Trust in the learned elasticity grows with the number of days
 * that had a non-reference price (w = n / (n + 15)), so the price moves from
 * the usual shelf price towards the profit-maximising one gradually.
 * A seeded ±10% exploration keeps prices varied, which is what elasticity learns from.
 */
export function autoPrice(s: GameState, id: ProductId): number {
  const p = PRODUCT[id]
  const m = s.model.products[id]
  const best = optimalPrice(id, m.elasticity, p.unitCost)
  const w = m.obs.priced / (m.obs.priced + 15)
  const target = p.refPrice * (1 - w) + best * w
  const jitter = 1 + (rngFor(s.seed, s.day, 10 + PRODUCTS.indexOf(p))() - 0.5) * 0.2
  return Math.max(5, Math.round((target * jitter) / 5) * 5)
}

/** Model-based order: forecast plus adaptive safety stock, minus what is still on the shelf. */
export function modelOrder(s: GameState, id: ProductId, price: number): number {
  const f = forecast(s.model, id, price, dayContext(s))
  const need = Math.ceil(f * (1 + s.model.safety))
  return Math.max(0, need - usableStock(s.inventory[id], s.day))
}

/** Manual-mode prefill: "sell what we sold yesterday" (or the model's first guess on day 1). */
export function naiveOrder(s: GameState, id: ProductId, price: number): number {
  const last = s.history[s.history.length - 1]
  const sold = last ? last.products.find((x) => x.id === id)!.sold : Math.round(forecast(s.model, id, price, dayContext(s)))
  return Math.max(0, sold - usableStock(s.inventory[id], s.day))
}

export function defaultPlan(s: GameState): Plan {
  const prices = byProduct((id) => (s.modules.autoPrice ? autoPrice(s, id) : s.prices[id]))
  const orders = byProduct((id) =>
    s.modules.autoOrder ? modelOrder(s, id, prices[id]) : naiveOrder(s, id, prices[id]),
  )
  return { prices, orders }
}

export const orderCost = (plan: Plan) =>
  PRODUCTS.reduce((c, p) => c + unitCostFor(p, plan.orders[p.id]) * plan.orders[p.id], 0)

/** Scales orders down proportionally so the purchase fits the cash on hand. */
export function fitToCash(plan: Plan, cash: number): Plan {
  const cost = orderCost(plan)
  if (cost <= cash) return plan
  // Smaller orders can fall out of a volume-discount tier, so shrink until it fits.
  let k = Math.max(0, cash) / cost
  let fitted: Plan = plan
  for (let i = 0; i < 50; i++) {
    fitted = { ...plan, orders: byProduct((id) => Math.floor(plan.orders[id] * k)) }
    if (orderCost(fitted) <= cash) break
    k *= 0.95
  }
  return fitted
}

// ── The day itself ─────────────────────────────────────────────────────

export function runDay(prev: GameState, rawPlan: Plan): { state: GameState; report: DayReport } {
  if (prev.status !== 'playing') throw new Error('Игра окончена')
  const day = prev.day
  const ctx = dayContext(prev)
  const plan = fitToCash(rawPlan, prev.cash)
  const ledger: LedgerEntry[] = []
  const inventory = byProduct((id) => prev.inventory[id].map((b) => ({ ...b })))
  let cash = prev.cash
  let purchases = 0

  // 1. Morning purchase.
  for (const p of PRODUCTS) {
    const qty = Math.max(0, Math.floor(plan.orders[p.id] || 0))
    if (!qty) continue
    const unit = unitCostFor(p, qty)
    inventory[p.id].push({ qty, unitCost: unit, expires: Number.isFinite(p.shelfLife) ? day + p.shelfLife - 1 : Infinity })
    purchases += qty * unit
    ledger.push({ day, kind: 'purchase', amount: -qty * unit, memo: `${p.name}: ${qty} шт × ${unit} ₽` })
  }
  cash -= purchases

  // 2. Customers arrive (hidden market) and buy, oldest batches first.
  let revenue = 0
  let cogs = 0
  let writeoff = 0
  const products: ProductDay[] = []
  PRODUCTS.forEach((p, i) => {
    const h = p.hidden
    const price = Math.max(1, Math.round(plan.prices[p.id]))
    const rand = rngFor(prev.seed, day, 100 + i)
    const mean =
      h.base * h.weather[ctx.weather] * (ctx.weekend ? h.weekend : 1) *
      Math.pow(price / p.refPrice, -h.elasticity) * ctx.traffic * Math.exp(0.12 * gaussian(rand))
    const demand = poisson(mean, rand)
    const batches = inventory[p.id].filter((b) => b.expires >= day).sort((a, b) => a.expires - b.expires)
    const available = batches.reduce((n, b) => n + b.qty, 0)
    let left = Math.min(demand, available)
    const sold = left
    for (const b of batches) {
      const take = Math.min(b.qty, left)
      b.qty -= take
      cogs += take * b.unitCost
      left -= take
      if (!left) break
    }
    // 3. End of day: whatever expires today is written off.
    let spoiled = 0
    let spoiledValue = 0
    for (const b of inventory[p.id]) {
      if (b.expires === day && b.qty > 0) {
        spoiled += b.qty
        spoiledValue += b.qty * b.unitCost
      }
    }
    writeoff += spoiledValue
    inventory[p.id] = inventory[p.id].filter((b) => b.qty > 0 && b.expires > day)
    revenue += sold * price
    if (spoiled) ledger.push({ day, kind: 'writeoff', amount: -spoiledValue, memo: `${p.name}: списано ${spoiled} шт (срок годности)` })
    products.push({
      id: p.id, price, ordered: plan.orders[p.id] || 0, available, demand, sold, spoiled,
      forecast: forecast(prev.model, p.id, price, ctx),
      stockout: available > 0 ? sold >= available : demand > 0,
    })
  })
  cash += revenue
  if (revenue) ledger.push({ day, kind: 'revenue', amount: revenue, memo: 'Выручка за день' })

  const rent = prev.stores.reduce((c, st) => c + STORE_KIND[st.kind].rent, 0)
  const wages = prev.stores.reduce((c, st) => c + STORE_KIND[st.kind].wages, 0)
  cash -= rent + wages
  ledger.push({ day, kind: 'rent', amount: -rent, memo: `Аренда, точек: ${prev.stores.length}` })
  ledger.push({ day, kind: 'wages', amount: -wages, memo: `Зарплата продавцов, точек: ${prev.stores.length}` })

  // 4. Learning: the model sees prices, sales and whether the shelf ran empty — not the true demand.
  let model: ModelState = { ...prev.model, products: { ...prev.model.products } }
  const adaptations: AdaptEntry[] = []
  for (const pd of products) {
    const r = learn(model, { id: pd.id, price: pd.price, sold: pd.sold, stockout: pd.stockout }, ctx)
    model.products[pd.id] = r.model
    const name = PRODUCT[pd.id].name
    const diff = pd.forecast > 0 ? Math.round(((pd.sold - pd.forecast) / pd.forecast) * 100) : 0
    if (r.skipped === 'censored') {
      adaptations.push({ day, subject: pd.id, skipped: 'censored',
        text: `${name}: полка опустела (${pd.sold} шт), прогноз ${Math.round(pd.forecast)}. Настоящий спрос неизвестен — шаг пропущен.` })
    } else if (r.changes.length) {
      adaptations.push({ day, subject: pd.id, changes: r.changes,
        text: `${name}: продано ${pd.sold}, прогноз ${Math.round(pd.forecast)} (${diff > 0 ? '+' : ''}${diff}%)${pd.stockout ? ', полка опустела' : ''}.` })
    }
  }
  if (prev.modules.autoOrder) {
    const stockouts = products.filter((p) => p.stockout && p.demand > p.sold).length
    const spoiledUnits = products.reduce((n, p) => n + p.spoiled, 0)
    const a = adaptSafety(model.safety, stockouts, spoiledUnits)
    if (a.reason) {
      adaptations.push({ day, subject: 'safety', changes: [],
        text: `Страховой запас ${pct(model.safety)} → ${pct(a.safety)}: ${a.reason}.` })
      model = { ...model, safety: a.safety }
    }
  }

  const wape = (() => {
    const sold = products.reduce((n, p) => n + p.sold, 0)
    const err = products.reduce((n, p) => n + Math.abs(p.sold - p.forecast), 0)
    return sold ? err / sold : 0
  })()

  const report: DayReport = {
    day, weather: ctx.weather, weekend: ctx.weekend, traffic: ctx.traffic,
    revenue, cogs, purchases, writeoff, rent, wages,
    profit: revenue - cogs - writeoff - rent - wages,
    cashStart: prev.cash, cashEnd: cash, products, wape, adaptations,
  }

  const next: GameState = {
    ...prev,
    day: day + 1,
    cash,
    inventory,
    prices: plan.prices,
    model,
    ledger: [...prev.ledger, ...ledger],
    history: [...prev.history, report],
    adaptLog: [...prev.adaptLog, ...adaptations],
  }
  next.status = statusOf(next)
  return { state: next, report }
}

const pct = (x: number) => `${Math.round(x * 100)}%`

/** Goal: a real chain — at least five points, one of them a supermarket — or 2 M ₽ of capital. */
export const goalReached = (s: GameState) =>
  (s.stores.length >= GOAL_STORES && s.stores.some((x) => x.kind === 'supermarket')) || capital(s) >= GOAL_CAPITAL

export function statusOf(s: GameState): Status {
  if (goalReached(s)) return 'won'
  if (s.cash < BANKRUPTCY_LIMIT) return 'bankrupt'
  return 'playing'
}

// ── Growth ─────────────────────────────────────────────────────────────

export function openStore(s: GameState, kind: StoreKind): GameState {
  const def = STORE_KIND[kind]
  if (s.cash < def.openCost) throw new Error('Не хватает денег')
  const next: GameState = {
    ...s,
    cash: s.cash - def.openCost,
    stores: [...s.stores, { id: Math.max(...s.stores.map((x) => x.id)) + 1, kind, openedDay: s.day }],
    ledger: [...s.ledger, { day: s.day, kind: 'capex', amount: -def.openCost, memo: `Открытие: ${def.label}` }],
  }
  next.status = statusOf(next)
  return next
}

export function buyModule(s: GameState, id: ModuleId): GameState {
  const def = MODULES.find((m) => m.id === id)!
  if (s.modules[id] || s.cash < def.cost) throw new Error('Нельзя купить модуль')
  return {
    ...s,
    cash: s.cash - def.cost,
    modules: { ...s.modules, [id]: true },
    ledger: [...s.ledger, { day: s.day, kind: 'module', amount: -def.cost, memo: `Модуль «${def.label}»` }],
  }
}

/** Forget everything learned; the game itself (cash, stores, stock) stays. */
export function resetModel(s: GameState): GameState {
  return {
    ...s,
    model: initialModel(s.model.learningRate),
    adaptLog: [...s.adaptLog, { day: s.day, subject: 'price', text: 'Модель сброшена к начальным параметрам.' }],
  }
}
