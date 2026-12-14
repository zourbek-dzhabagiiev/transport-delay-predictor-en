import type { AlertRecord } from '../types/domain'

export function alertIncidentPath(alert: AlertRecord, historical: boolean): string {
  const path = `/incident/${alert.trId}`
  return historical ? `${path}?${new URLSearchParams({ at: alert.t })}` : path
}
