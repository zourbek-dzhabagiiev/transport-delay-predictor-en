/** Форматирование задержки: «+6 мин 12 с», «−1 мин 20 с», «0 с». Знак важен: + опоздание, − опережение. */
export function formatDelay(seconds: number): string {
  const sign = seconds > 0 ? '+' : seconds < 0 ? '−' : ''
  const abs = Math.round(Math.abs(seconds))
  const m = Math.floor(abs / 60)
  const s = abs % 60
  if (m === 0) return `${sign}${s} с`
  return s === 0 ? `${sign}${m} мин` : `${sign}${m} мин ${s} с`
}

/** Короткий вариант для подписей на карте: «+6 мин». */
export function formatDelayShort(seconds: number): string {
  const sign = seconds > 0 ? '+' : seconds < 0 ? '−' : ''
  return `${sign}${Math.round(Math.abs(seconds) / 60)} мин`
}

/** Положительный интервал до остановки, без знака отклонения. */
export function formatHorizon(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return remainder ? `${minutes} мин ${remainder} с` : `${minutes} мин`
}

/** "2026-03-06 07:45:00" -> "07:45" */
export function hhmm(t: string): string {
  return t.slice(11, 16)
}

export function hhmmss(t: string): string {
  return t.slice(11, 19)
}
