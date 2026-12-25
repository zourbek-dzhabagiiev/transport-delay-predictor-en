import type { DispatcherApi, SnapshotRequest } from './api'
import type { AlertRecord, Snapshot, SystemStatus } from '../types/domain'

interface Frame {
  snapshot: Snapshot
  status: SystemStatus
  alerts: AlertRecord[]
}

const BASE = `${import.meta.env.BASE_URL}demo-data`

async function readJson<T>(name: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${BASE}/${name}`, { signal })
  if (!res.ok) throw new Error(`Demo ${name}: ${res.status}`)
  return (await res.json()) as T
}

async function readFrame({ at, source, signal }: SnapshotRequest = {}): Promise<Frame> {
  if (source === 'emulator') throw new Error('The demo has no emulator')
  const { frames } = await readJson<{ frames: string[] }>('index.json', signal)
  const time = at ?? frames[0]
  // only a time from the list gets into the file address, never an arbitrary ?at= string
  if (!frames.includes(time)) throw new Error(`The demo recording has no step ${time}`)
  return readJson<Frame>(`${time.replace(/\D/g, '')}.json`, signal)
}

/** Hosted demo: backend/export_demo.py has saved the backend answers to files beforehand. */
export const demoApi: DispatcherApi = {
  getSnapshot: async (request) => (await readFrame(request)).snapshot,
  getAlerts: async (request) => (await readFrame(request)).alerts,
  getStatus: async (request) => (await readFrame(request)).status,
  getWhatIf: async ({ trId }) => ({ trId, pointT: null, target: null, inputs: null, base: null, changed: null }),
}
