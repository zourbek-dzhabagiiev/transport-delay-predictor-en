import type { DispatcherApi } from './api'
import type { AlertRecord, Snapshot, SystemStatus } from '../types/domain'
import snapshot from './mock/snapshot.json'
import alerts from './mock/alerts.json'

/** Небольшая задержка, чтобы на экранах был виден режим загрузки (skeleton). */
const LATENCY_MS = 300
const wait = <T,>(value: T): Promise<T> => new Promise((resolve) => setTimeout(() => resolve(value), LATENCY_MS))

/**
 * Мок-реализация: данные собраны из настоящего датасета скриптом scripts/build_mock_data.py.
 * Прогноз в них ИМИТАЦИЯ (см. скрипт), пока нет ML-модуля.
 */
export const mockApi: DispatcherApi = {
  getSnapshot: () => wait(snapshot as unknown as Snapshot),
  // «сейчас» = время снимка: алерты из будущего не показываем
  getAlerts: () => wait((alerts as unknown as { alerts: AlertRecord[] }).alerts.filter((a) => a.t <= (snapshot as unknown as Snapshot).snapshotT)),
  getStatus: () =>
    wait<SystemStatus>({
      connection: 'online',
      source: 'emulator',
      lastUpdateAt: (snapshot as unknown as Snapshot).snapshotT,
      maeS: 75,
      baselineMaeS: 93,
    }),
}
