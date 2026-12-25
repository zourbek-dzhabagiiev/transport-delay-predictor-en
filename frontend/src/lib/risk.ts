import type { RiskLevel, Vehicle } from '../types/domain'

/**
 * Thresholds from the dataset README: early < -60 s, on time -60..120 s, late > 120 s.
 * Late is split into medium (120..300 s) and high (> 300 s): 5.5% of points are over 300 s late.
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
  high: 'High risk',
  medium: 'Medium risk',
  low: 'On schedule',
  early: 'Ahead of schedule',
  nodata: 'No data',
}

/** Short word for a list row. */
export const RISK_WORD: Record<RiskLevel, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  early: 'Early',
  nodata: 'No data',
}

/** List sort order: riskiest first. */
export const RISK_ORDER: Record<RiskLevel, number> = { high: 0, medium: 1, early: 2, low: 3, nodata: 4 }

export function riskOf(v: Vehicle): RiskLevel {
  return classifyRisk(v.forecastS, v.locationValid)
}

export function sortByRisk(vehicles: Vehicle[]): Vehicle[] {
  return [...vehicles].sort((a, b) => RISK_ORDER[riskOf(a)] - RISK_ORDER[riskOf(b)] || (b.forecastS ?? -Infinity) - (a.forecastS ?? -Infinity) || a.trId - b.trId)
}
