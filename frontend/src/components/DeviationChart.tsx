import type { DevPoint } from '../types/domain'
import { hhmm } from '../lib/format'

/** График «Задержка, с»: факт (сплошная линия) и прогноз (пунктир) на 10-15 минут вперёд. */
export function DeviationChart({ history, forecastS }: { history: DevPoint[]; forecastS: number | null }) {
  const w = 320
  const h = 110
  const values = [...history.map((p) => p.devS), ...(forecastS === null ? [] : [forecastS])]
  if (history.length === 0) return null
  const min = Math.min(0, ...values)
  const max = Math.max(60, ...values)
  const span = max - min || 1
  const step = w / Math.max(1, history.length + (forecastS === null ? -1 : 0))
  const y = (v: number) => h - ((v - min) / span) * h
  const line = history.map((p, i) => `${i * step},${y(p.devS)}`).join(' ')
  const last = history[history.length - 1]
  return (
    <figure className="chart">
      <figcaption className="caption">Задержка, с (факт по GPS и прогноз)</figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Задержка: на последней остановке по GPS ${last.devS} с${forecastS === null ? '' : `, прогноз ${forecastS} с`}`}>
        <line x1="0" x2={w} y1={y(0)} y2={y(0)} stroke="var(--hairline)" />
        <polyline points={line} fill="none" stroke="var(--ink)" strokeWidth="2" />
        {forecastS !== null && (
          <line x1={(history.length - 1) * step} y1={y(last.devS)} x2={history.length * step} y2={y(forecastS)} stroke="var(--action)" strokeWidth="2" strokeDasharray="5 4" />
        )}
      </svg>
      <div className="chart__axis caption">
        <span>{hhmm(history[0].t)}</span>
        <span>{hhmm(last.t)}{forecastS === null ? '' : ', дальше прогноз'}</span>
      </div>
    </figure>
  )
}
