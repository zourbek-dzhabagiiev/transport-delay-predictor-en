import type { DispatcherApi } from './api'
import type { AlertRecord, Snapshot, SystemStatus } from '../types/domain'
import snapshot from './mock/snapshot.json'
import alerts from './mock/alerts.json'

/** Небольшая задержка, чтобы на экранах был виден режим загрузки (skeleton). */
const LATENCY_MS = 300
const wait = <T,>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), LATENCY_MS))

const mockSnapshot: Snapshot = {
  ...snapshot,
  nextReplayT: null,
  vehicles: snapshot.vehicles.map((vehicle) => {
    const timestamp = (value: string) => Date.parse(value.replace(' ', 'T') + 'Z')
    return { ...vehicle, horizonS: (timestamp(vehicle.target.plannedAt) - timestamp(vehicle.pointT)) / 1000 }
  }),
}

/**
 * Мок-реализация: данные собраны из настоящего датасета скриптом scripts/build_mock_data.py.
 * Прогноз в них ИМИТАЦИЯ (см. скрипт), пока нет ML-модуля.
 */
export const mockApi: DispatcherApi = {
  getSnapshot: () => wait(mockSnapshot),
  // «сейчас» = время снимка: алерты из будущего не показываем
  getAlerts: () => wait((alerts as { alerts: AlertRecord[] }).alerts.filter((a) => a.t <= mockSnapshot.snapshotT)),
  getStatus: () =>
    wait<SystemStatus>({
      connection: 'online',
      source: 'emulator',
      lastUpdateAt: mockSnapshot.snapshotT,
      maeS: 75,
      baselineMaeS: 93,
    }),
}
