import type { DispatcherApi } from './api'
import type { AlertRecord, Snapshot, SystemStatus } from '../types/domain'
import snapshot from './mock/snapshot.json'
import alerts from './mock/alerts.json'

/** Small delay so the loading (skeleton) state is visible. */
const LATENCY_MS = 300
const wait = <T,>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), LATENCY_MS))
const timestamp = (value: string) => Date.parse(value.replace(' ', 'T') + 'Z')

const mockSnapshot: Snapshot = {
  ...snapshot,
  nextReplayT: null,
  vehicles: snapshot.vehicles.map((vehicle) => {
    return { ...vehicle, horizonS: (timestamp(vehicle.target.plannedAt) - timestamp(vehicle.pointT)) / 1000 }
  }),
}

/**
 * Mock implementation: scripts/build_mock_data.py builds the data from the dataset.
 * Its forecast is SIMULATED (see the script), with no ML module involved.
 */
export const mockApi: DispatcherApi = {
  getSnapshot: () => wait(mockSnapshot),
  // the mock demo has no model to recalculate with
  getWhatIf: ({ trId }) => wait({ trId, pointT: null, target: null, inputs: null, base: null, changed: null }),
  getAlerts: ({ at = mockSnapshot.snapshotT } = {}) => wait<AlertRecord[]>(alerts.alerts
    .filter((a) => a.t <= at)
    .map((a) => ({ ...a, active: timestamp(at) - timestamp(a.t) <= 3600_000 }))),
  getStatus: () =>
    wait<SystemStatus>({
      connection: 'online',
      source: 'emulator',
      lastUpdateAt: mockSnapshot.snapshotT,
      maeS: 56.94,
      baselineMaeS: 98.94,
      maeScope: 'offline',
      maeSplit: 'test',
    }),
}
