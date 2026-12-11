const rub = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })
const num1 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2, minimumFractionDigits: 2 })

export const money = (n: number) => `${n < 0 ? '−' : ''}${rub.format(Math.abs(Math.round(n)))} ₽`
export const signedMoney = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${rub.format(Math.abs(Math.round(n)))} ₽`
export const int = (n: number) => rub.format(Math.round(n))
export const factor = (n: number) => num1.format(n)
export const percent = (n: number) => `${Math.round(n * 100)}%`

export function cn(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(' ')
}

/** "1 точка", "2 точки", "5 точек". */
export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}
