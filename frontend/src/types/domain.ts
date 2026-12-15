/**
 * Доменные типы: единый «контракт данных» между фронтендом, backend и ML-модулем.
 * Backend должен отдавать данные в этой форме (см. docs/api-contract.md).
 * Время везде строкой "YYYY-MM-DD HH:MM:SS" (как в датасете), задержки в секундах.
 */

/** Целевая остановка прогнозной точки (из validate/points.csv + schedule). */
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
  /** задержка для участка, который заканчивается этой остановкой; нет поля, если неизвестна */
  delayS?: number
  /** true: delayS это прогноз на целевой остановке, иначе отклонение по GPS при прохождении */
  forecast?: boolean
}

export interface DevPoint {
  t: string
  devS: number
}

/** Почему у ТС из потока эмулятора есть или нет прогноза. */
export type LiveStatus = 'ready' | 'stale_gps' | 'no_passed_stop' | 'no_target' | 'no_signal'

export interface ForecastFactor {
  label: string
  effectS: number
}

/** Одно ТС на момент прогноза. */
export interface Vehicle {
  trId: number
  pointT: string | null
  /** false, если у ТС нет достоверных координат (location_valid=False) */
  locationValid: boolean
  lat: number | null
  lon: number | null
  heading: number | null
  speedKmh: number | null
  lastFixAt: string | null
  /** cur_dev_s: задержка на последней пройденной остановке, сек */
  curDevS: number | null
  /** прогноз задержки на целевой остановке через 10-15 мин, сек (в моке: имитация) */
  forecastS: number | null
  /** вероятность опоздания больше 120 с, 0..1 (в моке: имитация) */
  probability: number | null
  /** паттерны перед сбоем, выводимые из телеметрии */
  patterns: string[]
  reason: string | null
  /** проблемный участок: «остановка A – остановка B», null если неизвестен */
  problemSegment: string | null
  recommendation: string | null
  /** вклады наблюдений в прогноз, вместе дают forecastS */
  factors?: ForecastFactor[]
  /** геометрия проблемного участка для карты */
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

/** Наблюдения, которые можно заменить в расчёте «что если». */
export type WhatIfInput = 'curDevS' | 'meanSpeedKmh' | 'idleS'
export type WhatIfChanges = Partial<Record<WhatIfInput, number>>

export interface ModelForecast {
  forecastS: number
  probability: number
}

/** Пересчёт прогноза моделью. Все поля кроме trId равны null, если пересчитывать нечего. */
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

/** Состояние системы для шапки и баннеров. */
export interface SystemStatus {
  connection: ConnectionState
  source: DataSource
  lastUpdateAt: string
  /** MAE модели в секундах, с областью оценки в maeScope. */
  maeS: number | null
  /** MAE базового прогноза cur_dev_s (из README ≈ 93 c) */
  baselineMaeS: number | null
  maeScope?: 'offline' | null
  maeSplit?: string | null
  maeSampleCount?: number | null
}

/** Уровни риска (форма и слово, а не только цвет). */
export type RiskLevel = 'high' | 'medium' | 'low' | 'early' | 'nodata'
