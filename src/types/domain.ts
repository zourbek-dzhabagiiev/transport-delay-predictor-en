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
}

export interface DevPoint {
  t: string
  devS: number
}

/** Одно ТС на момент прогноза. */
export interface Vehicle {
  trId: number
  pointT: string
  /** false, если у ТС нет достоверных координат (location_valid=False) */
  locationValid: boolean
  lat: number | null
  lon: number | null
  heading: number | null
  speedKmh: number | null
  lastFixAt: string | null
  /** cur_dev_s: задержка на последней пройденной остановке, сек */
  curDevS: number
  /** прогноз задержки на целевой остановке через 10-15 мин, сек (в моке: имитация) */
  forecastS: number
  /** вероятность опоздания больше 120 с, 0..1 (в моке: имитация) */
  probability: number
  /** паттерны перед сбоем, выводимые из телеметрии */
  patterns: string[]
  reason: string
  /** проблемный участок: «остановка A – остановка B», null если неизвестен */
  problemSegment: string | null
  recommendation: string
  target: TargetStop
  devHistory: DevPoint[]
  route: RoutePoint[]
}

export interface Snapshot {
  snapshotT: string
  isMock: boolean
  vehicles: Vehicle[]
}

export interface AlertRecord {
  id: string
  trId: number
  t: string
  targetAddress: string
  curDevS: number
  forecastS: number
  pattern: string
}

export type ConnectionState = 'online' | 'degraded' | 'offline' | 'modelDown'
export type DataSource = 'emulator' | 'history'

/** Состояние системы для шапки и баннеров. */
export interface SystemStatus {
  connection: ConnectionState
  source: DataSource
  lastUpdateAt: string
  /** MAE модели за последний час, сек. null если модель недоступна */
  maeS: number | null
  /** MAE базового прогноза cur_dev_s (из README ≈ 93 c) */
  baselineMaeS: number
}

/** Уровни риска (форма и слово, а не только цвет). */
export type RiskLevel = 'high' | 'medium' | 'low' | 'early' | 'nodata'
