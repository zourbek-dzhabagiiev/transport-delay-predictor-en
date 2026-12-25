/**
 * Domain types: the data contract between frontend, backend and ML module.
 * The backend must return data in this shape (see docs/api-contract.md).
 * Times are "YYYY-MM-DD HH:MM:SS" strings (as in the dataset), delays are in seconds.
 */

/** Target stop of a forecast point (from validate/points.csv + schedule). */
export interface TargetStop {
  stopId: string
  address: string
  lat: number | null
  lon: number | null
  plannedAt: string
}

export interface RoutePoint {
  lat: number
  lon: number
  address: string
  /** delay of the leg ending at this stop; absent if unknown */
  delayS?: number
  /** true: delayS is the forecast at the target stop, otherwise the GPS deviation when passing */
  forecast?: boolean
}

export interface DevPoint {
  t: string
  devS: number
}

/** Why a vehicle from the emulator stream has or lacks a forecast. */
export type LiveStatus = 'ready' | 'stale_gps' | 'no_passed_stop' | 'no_target' | 'no_signal'

export interface ForecastFactor {
  label: string
  effectS: number
}

/** One vehicle at forecast time. */
export interface Vehicle {
  trId: number
  pointT: string | null
  /** false if the vehicle has no reliable coordinates (location_valid=False) */
  locationValid: boolean
  lat: number | null
  lon: number | null
  heading: number | null
  speedKmh: number | null
  lastFixAt: string | null
  /** cur_dev_s: delay at the last passed stop, s */
  curDevS: number | null
  /** delay forecast at the target stop 10-15 min ahead, s (simulated in the mock) */
  forecastS: number | null
  /** probability of a delay over 120 s, 0..1 (simulated in the mock) */
  probability: number | null
  /** patterns preceding a disruption, derived from telemetry */
  patterns: string[]
  reason: string | null
  /** problem segment: “stop A” – “stop B”, null if unknown */
  problemSegment: string | null
  recommendation: string | null
  /** contributions of observations to the forecast; they add up to forecastS */
  factors?: ForecastFactor[]
  /** problem segment geometry for the map */
  problemPath?: { lat: number; lon: number }[] | null
  target: TargetStop | null
  horizonS: number | null
  devHistory: DevPoint[]
  route: RoutePoint[]
  liveStatus?: LiveStatus
}

export interface Snapshot {
  snapshotT: string
  nextReplayT: string | null
  isMock: boolean
  vehicles: Vehicle[]
}

/** Observations that a what-if calculation can replace. */
export type WhatIfInput = 'curDevS' | 'meanSpeedKmh' | 'idleS'
export type WhatIfChanges = Partial<Record<WhatIfInput, number>>

export interface ModelForecast {
  forecastS: number
  probability: number
}

/** Model recalculation. All fields but trId are null if there is nothing to recalculate. */
export interface WhatIf {
  trId: number
  pointT: string | null
  target: TargetStop | null
  inputs: Record<WhatIfInput, number | null> | null
  base: ModelForecast | null
  changed: ModelForecast | null
}

export interface AlertRecord {
  id: string
  trId: number
  t: string
  targetAddress: string
  curDevS: number
  forecastS: number
  pattern: string
  active: boolean
}

export type ConnectionState = 'online' | 'degraded' | 'offline' | 'modelDown'
export type DataSource = 'emulator' | 'history'

/** System state for the header and banners. */
export interface SystemStatus {
  connection: ConnectionState
  source: DataSource
  lastUpdateAt: string
  /** Model MAE in seconds; maeScope says what it was measured on. */
  maeS: number | null
  /** MAE of the cur_dev_s baseline forecast */
  baselineMaeS: number | null
  maeScope?: 'offline' | null
  maeSplit?: string | null
  maeSampleCount?: number | null
}

/** Risk levels (shown by shape and word, not only color). */
export type RiskLevel = 'high' | 'medium' | 'low' | 'early' | 'nodata'
