import { RiskIcon } from '../../components/RiskIcon'
import type { RiskLevel } from '../../types/domain'

const ITEMS: [RiskLevel, string][] = [
  ['low', 'Низкий: до +2 мин'],
  ['medium', 'Средний: +2…+5 мин'],
  ['high', 'Высокий: более +5 мин'],
  ['early', 'Раньше графика: от −1 мин'],
  ['nodata', 'Нет прогноза'],
]

/** Легенда карты: цвет + форма значка + слово (цвет не единственный носитель смысла). */
export function MapLegend() {
  return (
    <div className="legend">
      <span className="caption">Риск задержки на остановке</span>
      <ul>
        {ITEMS.map(([level, text]) => (
          <li key={level}>
            <RiskIcon level={level} />
            {text}
          </li>
        ))}
        <li>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2 13 13 8 10.5 3 13z" fill="var(--ink)" /></svg>
          Направление движения
        </li>
        <li>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M1 5h14M1 11h4m2 0h4m2 0h2" stroke="var(--ink)" strokeWidth="2" /></svg>
          Маршрут: по GPS / прогноз
        </li>
      </ul>
    </div>
  )
}
