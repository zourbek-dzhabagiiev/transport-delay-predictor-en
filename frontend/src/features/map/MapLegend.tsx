import { RiskIcon } from '../../components/RiskIcon'
import type { RiskLevel } from '../../types/domain'

const ITEMS: [RiskLevel, string][] = [
  ['low', 'Low: up to +2 min'],
  ['medium', 'Medium: +2…+5 min'],
  ['high', 'High: over +5 min'],
  ['early', 'Early: over 1 min ahead'],
  ['nodata', 'No forecast'],
]

/** Map legend: color, icon shape and word, so color is not the only cue. */
export function MapLegend() {
  return (
    <div className="legend">
      <span className="caption">Delay risk at the stop</span>
      <ul>
        {ITEMS.map(([level, text]) => (
          <li key={level}>
            <RiskIcon level={level} />
            {text}
          </li>
        ))}
        <li>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2 13 13 8 10.5 3 13z" fill="var(--ink)" /></svg>
          Direction of travel
        </li>
        <li>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M1 5h14M1 11h4m2 0h4m2 0h2" stroke="var(--ink)" strokeWidth="2" /></svg>
          Route: GPS / forecast
        </li>
      </ul>
    </div>
  )
}
