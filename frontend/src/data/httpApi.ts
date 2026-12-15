import type { DispatcherApi, SnapshotRequest, WhatIfRequest } from './api'
import type { AlertRecord, Snapshot, SystemStatus, WhatIf } from '../types/domain'

/**
 * Реальный backend. Базовый адрес берётся из VITE_API_BASE_URL и проверяется:
 * разрешены только http(s), чтобы в запрос не подставилась опасная схема (скриптовые и data-URL).
 * Не кладите в VITE_* секреты: всё, что начинается с VITE_, попадает в браузерный бандл.
 */
function safeBaseUrl(raw: string | undefined): string {
  const value = raw ?? '/api/v1'
  if (value.startsWith('/')) return value.replace(/\/$/, '')
  const url = new URL(value)
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('VITE_API_BASE_URL: разрешены только http(s)')
  return url.toString().replace(/\/$/, '')
}

const BASE = safeBaseUrl(import.meta.env.VITE_API_BASE_URL)

async function getJson<T>(path: string, { at, source, signal }: SnapshotRequest = {}, extra: Record<string, number> = {}): Promise<T> {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(extra)) params.set(name, String(value))
  if (at !== undefined) params.set('at', at)
  if (source === 'emulator') params.set('source', source)
  const query = params.size ? `?${params}` : ''
  const res = await fetch(`${BASE}${path}${query}`, { headers: { Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store', signal })
  if (!res.ok) throw new Error(`API ${path}: ${res.status}`)
  // Данные с сервера считаем недоверенными: здесь можно добавить проверку схемы (например, zod).
  return (await res.json()) as T
}

export const httpApi: DispatcherApi = {
  getSnapshot: (request) => getJson<Snapshot>('/snapshot', request),
  getAlerts: (request) => getJson<AlertRecord[]>('/alerts', request),
  getStatus: (request) => getJson<SystemStatus>('/status', request),
  getWhatIf: ({ trId, changes, ...request }: WhatIfRequest) => getJson<WhatIf>('/what-if', request, { trId, ...changes }),
}
