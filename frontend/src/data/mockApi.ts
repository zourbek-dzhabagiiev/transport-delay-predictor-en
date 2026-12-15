import type { DispatcherApi } from './api'
import type { AlertRecord, Snapshot, SystemStatus } from '../types/domain'
import snapshot from './mock/snapshot.json'
import alerts from './mock/alerts.json'

/** Небольшая задержка, чтобы на экранах был виден режим загрузки (skeleton). */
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
 * Мок-реализация: данные собраны из настоящего датасета скриптом scripts/build_mock_data.py.
 * Прогноз в них ИМИТАЦИЯ (см. скрипт), пока нет ML-модуля.
 */
export const mockApi: DispatcherApi = {
  getSnapshot: () => wait(mockSnapshot),
  // в демо на заглушках модели нет, пересчитывать нечем
  getWhatIf: ({ trId }) => wait({ trId, pointT: null, target: null, inputs: null, base: null, changed: null }),
  getAlerts: ({ at = mockSnapshot.snapshotT } = {}) => wait<AlertRecord[]>(alerts.alerts
    .filter((a) => a.t <= at)
    .map((a) => ({ ...a, active: timestamp(at) - timestamp(a.t) <= 3600_000 }))),
  getStatus: () =>
    wait<SystemStatus>({
      connection: 'online',
      source: 'emulator',
      lastUpdateAt: mockSnapshot.snapshotT,
      maeS: 75,
      baselineMaeS: 93,
    }),
}
