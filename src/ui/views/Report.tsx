import { PRODUCT, WEATHER_ICON, WEATHER_LABEL } from '../../engine/data'
import { PARAM_LABEL } from '../../engine/model'
import type { DayReport } from '../../engine/sim'
import { SoldBar } from '../charts'
import { Button, Sheet } from '../kit'
import { cn, factor, int, money, percent, signedMoney } from '../format'

export function Report({ report, onClose }: { report: DayReport | null; onClose: () => void }) {
  if (!report) return null
  const r = report
  const max = Math.max(...r.products.map((p) => Math.max(p.demand, p.sold, p.forecast)))
  const lost = r.products.reduce((n, p) => n + Math.max(0, p.demand - p.sold) * p.price, 0)
  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={`Итоги дня ${r.day}`}
      footer={<Button variant="primary" size="lg" className="w-full" onClick={onClose} autoFocus>Дальше: день {r.day + 1}</Button>}
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <div className="eyebrow">{WEATHER_ICON[r.weather]} {WEATHER_LABEL[r.weather]}{r.weekend ? ' · выходной' : ''}</div>
          <div className={cn('mt-1 text-4xl font-bold tabular-nums', r.profit >= 0 ? 'text-lime-text' : 'text-destructive-text')}>
            {signedMoney(r.profit)}
          </div>
          <div className="text-sm text-muted-foreground">прибыль за день</div>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm tabular-nums sm:text-right">
          <dt className="text-muted-foreground">Выручка</dt><dd className="font-semibold">{money(r.revenue)}</dd>
          <dt className="text-muted-foreground">Себестоимость</dt><dd>− {money(r.cogs)}</dd>
          <dt className="text-muted-foreground">Списания</dt><dd className={cn(r.writeoff > 0 && 'text-warning-text')}>− {money(r.writeoff)}</dd>
          <dt className="text-muted-foreground">Аренда и зарплата</dt><dd>− {money(r.rent + r.wages)}</dd>
        </dl>
      </div>

      <h3 className="mt-6 mb-2 font-semibold">Продажи против прогноза</h3>
      <p className="mb-3 text-xs text-muted-foreground">
        <span className="mr-3 inline-flex items-center gap-1"><i className="inline-block h-2 w-3 rounded bg-chart-1" />продано</span>
        <span className="mr-3 inline-flex items-center gap-1"><i className="inline-block h-3 w-0.5 bg-lime" />прогноз</span>
        <span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-3 rounded bg-warning/35" />ушли без покупки</span>
      </p>
      <ul className="space-y-3">
        {r.products.map((p) => (
          <li key={p.id} className="grid grid-cols-[1.5rem_1fr] gap-x-2">
            <span aria-hidden>{PRODUCT[p.id].icon}</span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-medium">{PRODUCT[p.id].name}</span>
                <span className="tabular-nums text-muted-foreground">
                  {int(p.sold)} из {int(p.available)} · прогноз {int(p.forecast)}
                  {p.demand > p.sold && <span className="text-warning-text"> · не хватило {int(p.demand - p.sold)}</span>}
                  {p.spoiled > 0 && <span className="text-warning-text"> · списано {int(p.spoiled)}</span>}
                </span>
              </div>
              <div className="mt-1.5"><SoldBar sold={p.sold} forecast={p.forecast} demand={p.demand} max={max} /></div>
            </div>
          </li>
        ))}
      </ul>
      {lost > 0 && (
        <p className="mt-3 text-sm text-warning-text">Упущенная выручка из-за пустых полок: ≈ {money(lost)}.</p>
      )}

      <h3 className="mt-6 mb-2 font-semibold">Чему научилась модель</h3>
      <p className="mb-2 text-xs text-muted-foreground">Ошибка прогноза за день: {percent(r.wape)} (взвешенная по продажам).</p>
      {r.adaptations.length === 0 ? (
        <p className="text-sm text-muted-foreground">Прогноз совпал с продажами — веса почти не изменились.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {r.adaptations.map((a, i) => (
            <li key={i} className="rounded-lg bg-surface-2 px-3 py-2">
              <div>{a.text}</div>
              {a.changes && a.changes.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-muted-foreground">
                  {a.changes.map((c) => (
                    <span key={c.param}>
                      {PARAM_LABEL(c.param)} {factor(c.from)} → <b className={c.to > c.from ? 'text-success-text' : 'text-destructive-text'}>{factor(c.to)}</b>
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
