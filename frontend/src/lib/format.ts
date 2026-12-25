/** Formats a delay: "+6 min 12 s", "−1 min 20 s", "0 s". + means late, − means ahead. */
const signOf = (seconds: number, shown: number) => shown === 0 ? '' : seconds > 0 ? '+' : '−'

export function formatDelay(seconds: number): string {
  const abs = Math.round(Math.abs(seconds))
  const sign = signOf(seconds, abs)
  const m = Math.floor(abs / 60)
  const s = abs % 60
  if (m === 0) return `${sign}${s} s`
  return s === 0 ? `${sign}${m} min` : `${sign}${m} min ${s} s`
}

/** Short form for map labels: "+6 min". */
export function formatDelayShort(seconds: number): string {
  const minutes = Math.round(Math.abs(seconds) / 60)
  return `${signOf(seconds, minutes)}${minutes} min`
}

/** Time until the stop: positive, without a deviation sign. */
export function formatHorizon(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return remainder ? `${minutes} min ${remainder} s` : `${minutes} min`
}

/** "2026-03-06 07:45:00" -> "07:45" */
export function hhmm(t: string): string {
  return t.slice(11, 16)
}

export function hhmmss(t: string): string {
  return t.slice(11, 19)
}
