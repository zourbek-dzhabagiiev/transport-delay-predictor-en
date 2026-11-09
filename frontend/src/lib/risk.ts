import type { RiskLevel, Vehicle } from '../types/domain'

/**
 * Пороги из README датасета: early < -60 с, ontime -60..120 с, late > 120 с.
 * Позднее делим на средний (120..300 с) и высокий (> 300 с): у 5,5% точек задержка > 300 с.
 */
export const THRESHOLDS = { earlyS: -60, mediumS: 120, highS: 300 } as const

export function classifyRisk(forecastS: number | null, locationValid: boolean): RiskLevel {
  if (!locationValid || forecastS === null) return 'nodata'
  if (forecastS > THRESHOLDS.highS) return 'high'
  if (forecastS > THRESHOLDS.mediumS) return 'medium'
  if (forecastS < THRESHOLDS.earlyS) return 'early'
  return 'low'
}

export const RISK_LABEL: Record<RiskLevel, string> = {
  high: 'Высокий риск',
  medium: 'Средний риск',
  low: 'В графике',
  early: 'Раньше графика',
  nodata: 'Нет данных',
}

/** Короткое слово для строки списка. */
export const RISK_WORD: Record<RiskLevel, string> = {
  high: 'Высокий',
  medium: 'Средний',
  low: 'Низкий',
  early: 'Раньше',
  nodata: 'Нет данных',
}

/** Порядок сортировки списка: сначала самые опасные. */
const ORDER: Record<RiskLevel, number> = { high: 0, medium: 1, early: 2, low: 3, nodata: 4 }

export function riskOf(v: Vehicle): RiskLevel {
  return classifyRisk(v.forecastS, v.locationValid)
}

export function sortByRisk(vehicles: Vehicle[]): Vehicle[] {
  return [...vehicles].sort((a, b) => ORDER[riskOf(a)] - ORDER[riskOf(b)] || (b.forecastS ?? -Infinity) - (a.forecastS ?? -Infinity) || a.trId - b.trId)
}
