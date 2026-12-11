// Adaptive demand model. It starts from the owner's rule of thumb and learns
// from each day's sales, with no access to the hidden market values.
//
//   forecast = base × weather[w] × (weekend ? weekendFactor : 1) × (price/ref)^-elasticity × traffic
//
// Learning is online gradient descent on the log error, so each factor moves
// by a percentage, never jumps, and stays positive.

import { PRODUCTS, PRODUCT, WEATHERS, type ProductId, type Weather } from './data'

export interface ProductModel {
  base: number
  weather: Record<Weather, number>
  weekend: number
  elasticity: number
  obs: { total: number; weather: Record<Weather, number>; weekend: number; priced: number }
}

export interface ModelState {
  products: Record<ProductId, ProductModel>
  /** Share of the forecast kept as safety stock by auto-ordering (rule-based adaptation). */
  safety: number
  /** Step size for the factor updates. 0 freezes the model. */
  learningRate: number
}

/** Starting guesses: what a new kiosk owner would assume, deliberately imperfect. */
const PRIOR_BASE: Record<ProductId, number> = {
  water: 30, coffee: 20, pastry: 45, icecream: 25, snacks: 30, umbrella: 3,
}
export const DEFAULT_LEARNING_RATE = 0.3
export const DEFAULT_SAFETY = 0.15
export const SAFETY_MIN = 0
export const SAFETY_MAX = 0.6
const ELASTICITY_MIN = 0.3
const ELASTICITY_MAX = 4
const FACTOR_MIN = 0.05
const FACTOR_MAX = 10

export function initialModel(learningRate = DEFAULT_LEARNING_RATE): ModelState {
  const products = {} as Record<ProductId, ProductModel>
  for (const p of PRODUCTS) {
    products[p.id] = {
      base: PRIOR_BASE[p.id],
      weather: { sunny: 1, hot: 1, rain: 1, cold: 1 },
      weekend: 1,
      elasticity: 1,
      obs: { total: 0, weather: { sunny: 0, hot: 0, rain: 0, cold: 0 }, weekend: 0, priced: 0 },
    }
  }
  return { products, safety: DEFAULT_SAFETY, learningRate }
}

export interface DayContext {
  weather: Weather
  weekend: boolean
  traffic: number
}

export interface ForecastParts {
  base: number
  weather: number
  weekend: number
  price: number
  traffic: number
  total: number
}

export function forecastParts(m: ProductModel, id: ProductId, price: number, ctx: DayContext): ForecastParts {
  const ref = PRODUCT[id].refPrice
  const parts = {
    base: m.base,
    weather: m.weather[ctx.weather],
    weekend: ctx.weekend ? m.weekend : 1,
    price: Math.pow(price / ref, -m.elasticity),
    traffic: ctx.traffic,
  }
  return { ...parts, total: parts.base * parts.weather * parts.weekend * parts.price * parts.traffic }
}

export function forecast(model: ModelState, id: ProductId, price: number, ctx: DayContext): number {
  return forecastParts(model.products[id], id, price, ctx).total
}

export type ParamKey = 'base' | `weather.${Weather}` | 'weekend' | 'elasticity'

export interface ParamChange {
  param: ParamKey
  from: number
  to: number
}

export interface Observation {
  id: ProductId
  price: number
  sold: number
  /** True if the shelf ran empty: real demand was at least `sold`, maybe more. */
  stockout: boolean
}

export interface UpdateResult {
  model: ProductModel
  predicted: number
  changes: ParamChange[]
  /** Why the step was skipped, when it was. */
  skipped?: 'censored' | 'frozen'
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/**
 * One learning step from one product-day.
 * Censored data: on a stockout we only know demand ≥ sold. If the model
 * already predicted more than that, the day carries no evidence that the
 * forecast was too high, so it is skipped instead of teaching a wrong lesson.
 */
export function learn(model: ModelState, obs: Observation, ctx: DayContext): UpdateResult {
  const m = model.products[obs.id]
  const predicted = forecast(model, obs.id, obs.price, ctx)
  const lr = model.learningRate
  if (lr <= 0) return { model: m, predicted, changes: [], skipped: 'frozen' }
  const err = Math.log(obs.sold + 0.5) - Math.log(predicted + 0.5)
  if (obs.stockout && err < 0) return { model: m, predicted, changes: [], skipped: 'censored' }

  const next: ProductModel = {
    base: m.base,
    weather: { ...m.weather },
    weekend: m.weekend,
    elasticity: m.elasticity,
    obs: {
      total: m.obs.total + 1,
      weather: { ...m.obs.weather, [ctx.weather]: m.obs.weather[ctx.weather] + 1 },
      weekend: m.obs.weekend + (ctx.weekend ? 1 : 0),
      priced: m.obs.priced,
    },
  }
  // The level is shared by every day, so it moves slower than the specific factors.
  next.base = clamp(m.base * Math.exp(lr * 0.5 * err), 0.1, 10_000)
  next.weather[ctx.weather] = clamp(m.weather[ctx.weather] * Math.exp(lr * err), FACTOR_MIN, FACTOR_MAX)
  if (ctx.weekend) next.weekend = clamp(m.weekend * Math.exp(lr * err), FACTOR_MIN, FACTOR_MAX)
  const x = Math.log(obs.price / PRODUCT[obs.id].refPrice)
  if (Math.abs(x) > 0.02) {
    // d(loss)/d(elasticity) = err × x; prices only teach elasticity when they differ from the reference.
    next.elasticity = clamp(m.elasticity - lr * 3 * err * x, ELASTICITY_MIN, ELASTICITY_MAX)
    next.obs.priced = m.obs.priced + 1
  }

  const changes: ParamChange[] = []
  const push = (param: ParamKey, from: number, to: number) => {
    if (Math.abs(to - from) / Math.max(Math.abs(from), 1e-9) >= 0.005) changes.push({ param, from, to })
  }
  push('base', m.base, next.base)
  push(`weather.${ctx.weather}`, m.weather[ctx.weather], next.weather[ctx.weather])
  if (ctx.weekend) push('weekend', m.weekend, next.weekend)
  push('elasticity', m.elasticity, next.elasticity)
  return { model: next, predicted, changes }
}

/**
 * Rule-based adaptation of the safety stock: a stockout means we were too
 * cautious, spoilage means we bought too much. Returns the new value and why.
 */
export function adaptSafety(
  safety: number,
  stockouts: number,
  spoiledUnits: number,
): { safety: number; reason?: string } {
  if (stockouts > 0 && spoiledUnits === 0) {
    const s = clamp(+(safety + 0.05).toFixed(2), SAFETY_MIN, SAFETY_MAX)
    return s === safety ? { safety } : { safety: s, reason: `товар закончился у ${stockouts} поз.` }
  }
  if (spoiledUnits > 0 && stockouts === 0) {
    const s = clamp(+(safety - 0.05).toFixed(2), SAFETY_MIN, SAFETY_MAX)
    return s === safety ? { safety } : { safety: s, reason: `списано ${spoiledUnits} шт.` }
  }
  return { safety }
}

/**
 * Price that maximises (p − c) × p^-e for a constant-elasticity demand:
 * p* = c·e/(e−1). Clamped to a sane shelf range; when demand is inelastic
 * (e ≤ 1.05) the formula has no maximum, so the cap applies.
 */
export function optimalPrice(id: ProductId, elasticity: number, unitCost: number): number {
  const ref = PRODUCT[id].refPrice
  const lo = Math.max(unitCost * 1.1, ref * 0.7)
  const hi = ref * 1.6
  const p = elasticity > 1.05 ? (unitCost * elasticity) / (elasticity - 1) : hi
  return Math.round(clamp(p, lo, hi) / 5) * 5
}

export const PARAM_LABEL = (k: ParamKey): string => {
  if (k === 'base') return 'базовый спрос'
  if (k === 'weekend') return 'выходные'
  if (k === 'elasticity') return 'эластичность'
  const w = k.split('.')[1] as Weather
  return { sunny: 'солнце', hot: 'жара', rain: 'дождь', cold: 'холод' }[w]
}

export { WEATHERS }
