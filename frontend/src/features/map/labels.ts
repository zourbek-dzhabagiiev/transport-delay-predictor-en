import type { Vehicle } from '../../types/domain'
import { formatDelayShort } from '../../lib/format'
import { riskOf } from '../../lib/risk'

/** Marker label: "7001 +6 min", "on schedule", "no coordinates". */
export function formatDeltaLabel(v: Vehicle): string {
  const level = riskOf(v)
  if (!v.locationValid) return `${v.trId}, no coordinates`
  if (v.forecastS === null) return `${v.trId} · no forecast`
  if (level === 'low') return `${v.trId} on schedule`
  return `${v.trId} ${formatDelayShort(v.forecastS)}`
}
