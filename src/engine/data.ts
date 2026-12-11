// Static game data: products, weather, store formats, automation modules.
// "hidden" values are the real market. The model never reads them: it only
// sees sales, and learns its own factors from those (see model.ts).

export type Weather = 'sunny' | 'hot' | 'rain' | 'cold'
export const WEATHERS: Weather[] = ['sunny', 'hot', 'rain', 'cold']

export const WEATHER_LABEL: Record<Weather, string> = {
  sunny: 'Солнечно',
  hot: 'Жара',
  rain: 'Дождь',
  cold: 'Холодно',
}
export const WEATHER_ICON: Record<Weather, string> = {
  sunny: '☀️',
  hot: '🔥',
  rain: '🌧️',
  cold: '❄️',
}

export type ProductId = 'water' | 'coffee' | 'pastry' | 'icecream' | 'snacks' | 'umbrella'

export interface ProductDef {
  id: ProductId
  name: string
  icon: string
  unitCost: number // ₽ per unit before volume discount
  refPrice: number // reference shelf price, ₽
  shelfLife: number // days a batch can be sold; Infinity = does not spoil
  hidden: {
    base: number // units per day for one kiosk, sunny weekday, at refPrice
    weather: Record<Weather, number>
    weekend: number
    elasticity: number // demand ∝ (price/refPrice)^-elasticity
  }
}

export const PRODUCTS: ProductDef[] = [
  {
    id: 'water', name: 'Вода', icon: '💧', unitCost: 25, refPrice: 60, shelfLife: Infinity,
    hidden: { base: 40, weather: { sunny: 1.2, hot: 1.9, rain: 0.7, cold: 0.55 }, weekend: 1.2, elasticity: 1.4 },
  },
  {
    id: 'coffee', name: 'Кофе', icon: '☕', unitCost: 35, refPrice: 150, shelfLife: Infinity,
    hidden: { base: 30, weather: { sunny: 1, hot: 0.65, rain: 1.3, cold: 1.65 }, weekend: 0.8, elasticity: 1.1 },
  },
  {
    id: 'pastry', name: 'Выпечка', icon: '🥐', unitCost: 30, refPrice: 80, shelfLife: 1,
    hidden: { base: 35, weather: { sunny: 1, hot: 0.85, rain: 0.9, cold: 1.15 }, weekend: 1.35, elasticity: 1.8 },
  },
  {
    id: 'icecream', name: 'Мороженое', icon: '🍦', unitCost: 40, refPrice: 110, shelfLife: 4,
    hidden: { base: 20, weather: { sunny: 1.4, hot: 2.6, rain: 0.3, cold: 0.2 }, weekend: 1.5, elasticity: 1.5 },
  },
  {
    id: 'snacks', name: 'Снеки', icon: '🥨', unitCost: 45, refPrice: 100, shelfLife: Infinity,
    hidden: { base: 25, weather: { sunny: 1, hot: 0.9, rain: 1.1, cold: 1 }, weekend: 1.4, elasticity: 2.2 },
  },
  {
    id: 'umbrella', name: 'Зонты', icon: '☂️', unitCost: 250, refPrice: 600, shelfLife: Infinity,
    hidden: { base: 2, weather: { sunny: 0.2, hot: 0.1, rain: 6, cold: 0.8 }, weekend: 0.9, elasticity: 0.8 },
  },
]

export const PRODUCT: Record<ProductId, ProductDef> = Object.fromEntries(
  PRODUCTS.map((p) => [p.id, p]),
) as Record<ProductId, ProductDef>

export type StoreKind = 'kiosk' | 'minimarket' | 'supermarket'

export interface StoreKindDef {
  kind: StoreKind
  label: string
  icon: string
  openCost: number
  rent: number // ₽ per day
  wages: number // ₽ per day
  traffic: number // demand multiplier vs one kiosk
}

export const STORE_KINDS: StoreKindDef[] = [
  { kind: 'kiosk', label: 'Ларёк', icon: '🏪', openCost: 60_000, rent: 1_500, wages: 2_000, traffic: 1 },
  { kind: 'minimarket', label: 'Магазин у дома', icon: '🏬', openCost: 250_000, rent: 5_000, wages: 6_000, traffic: 3.5 },
  { kind: 'supermarket', label: 'Супермаркет', icon: '🏢', openCost: 1_200_000, rent: 18_000, wages: 20_000, traffic: 12 },
]
export const STORE_KIND: Record<StoreKind, StoreKindDef> = Object.fromEntries(
  STORE_KINDS.map((s) => [s.kind, s]),
) as Record<StoreKind, StoreKindDef>

export type ModuleId = 'autoOrder' | 'autoPrice'
export interface ModuleDef {
  id: ModuleId
  label: string
  cost: number
  description: string
}
export const MODULES: ModuleDef[] = [
  {
    id: 'autoOrder', label: 'Автозакупка', cost: 15_000,
    description: 'Каждое утро заказывает товар по прогнозу модели и сам подбирает страховой запас.',
  },
  {
    id: 'autoPrice', label: 'Автоцена', cost: 25_000,
    description: 'Ставит цену, которая даёт максимум прибыли при выученной эластичности спроса.',
  },
]

/** Volume discount on purchases: the bigger the network, the cheaper the stock. */
export function unitCostFor(p: ProductDef, qty: number): number {
  const k = qty >= 1000 ? 0.8 : qty >= 200 ? 0.9 : 1
  return Math.round(p.unitCost * k)
}

export const START_CASH = 30_000
export const GOAL_STORES = 5
export const GOAL_CAPITAL = 2_000_000
export const BANKRUPTCY_LIMIT = -20_000
export const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
