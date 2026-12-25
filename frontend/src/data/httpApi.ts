import type { DispatcherApi, SnapshotRequest, WhatIfRequest } from './api'
import type { AlertRecord, Snapshot, SystemStatus, WhatIf } from '../types/domain'

/**
 * Real backend. The base URL comes from VITE_API_BASE_URL and only http(s) is allowed,
 * so a dangerous scheme (script or data URL) cannot get into requests.
 * Never put secrets in VITE_*: everything starting with VITE_ ends up in the browser bundle.
 */
function safeBaseUrl(raw: string | undefined): string {
  const value = raw ?? '/api/v1'
  if (value.startsWith('/')) return value.replace(/\/$/, '')
  const url = new URL(value)
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('VITE_API_BASE_URL: only http(s) is allowed')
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
  // Server data is untrusted: schema validation (zod, for example) could be added here.
  return (await res.json()) as T
}

export const httpApi: DispatcherApi = {
  getSnapshot: (request) => getJson<Snapshot>('/snapshot', request),
  getAlerts: (request) => getJson<AlertRecord[]>('/alerts', request),
  getStatus: (request) => getJson<SystemStatus>('/status', request),
  getWhatIf: ({ trId, changes, ...request }: WhatIfRequest) => getJson<WhatIf>('/what-if', request, { trId, ...changes }),
}
