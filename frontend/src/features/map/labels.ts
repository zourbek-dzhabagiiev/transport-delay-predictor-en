import type { Vehicle } from '../../types/domain'
import { formatDelayShort } from '../../lib/format'
import { riskOf } from '../../lib/risk'

/** Подпись у маркера: «7001 +6 мин», «в графике», «нет координат». */
export function formatDeltaLabel(v: Vehicle): string {
  const level = riskOf(v)
  if (!v.locationValid) return `${v.trId}, нет координат`
  if (v.forecastS === null) return `${v.trId} · нет прогноза`
  if (level === 'low') return `${v.trId} в графике`
  return `${v.trId} ${formatDelayShort(v.forecastS)}`
}
