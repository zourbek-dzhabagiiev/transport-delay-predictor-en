import type { Snapshot } from '../types/domain'

export function withoutForecast(snapshot: Snapshot): Snapshot {
  return {
    ...snapshot,
    vehicles: snapshot.vehicles.map((vehicle) => ({
      ...vehicle,
      forecastS: null,
      probability: null,
      target: null,
      horizonS: null,
      patterns: [],
      reason: null,
      problemSegment: null,
      problemPath: null,
      factors: [],
      recommendation: null,
    })),
  }
}
