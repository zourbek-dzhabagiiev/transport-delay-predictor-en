import type { DevPoint } from '../types/domain'
import { hhmm } from '../lib/format'

/** Delay chart: actual (solid line) and the forecast 10-15 minutes ahead (dashed). */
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
      <figcaption className="caption">Delay, s (GPS actual and forecast)</figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Delay: ${Math.round(last.devS)} s at the last stop by GPS${forecastS === null ? '' : `, forecast ${Math.round(forecastS)} s`}`}>
        <line x1="0" x2={w} y1={y(0)} y2={y(0)} stroke="var(--hairline)" />
        <polyline points={line} fill="none" stroke="var(--ink)" strokeWidth="2" />
        {forecastS !== null && (
          <line x1={(history.length - 1) * step} y1={y(last.devS)} x2={history.length * step} y2={y(forecastS)} stroke="var(--action)" strokeWidth="2" strokeDasharray="5 4" />
        )}
      </svg>
      <div className="chart__axis caption">
        <span>{hhmm(history[0].t)}</span>
        <span>{hhmm(last.t)}{forecastS === null ? '' : ', then forecast'}</span>
      </div>
    </figure>
  )
}
