import type { AlertRecord, Snapshot, SystemStatus } from '../types/domain'

/**
 * Интерфейс доступа к данным. Экраны знают только про него.
 * Реализации: mockApi.ts (данные из датасета), httpApi.ts (реальный backend).
 * Выбор реализации: src/data/index.ts (переменная окружения VITE_API_MODE).
 */
export interface DispatcherApi {
  /** Текущий срез: все ТС с прогнозом и позицией. Backend: GET /api/v1/snapshot */
  getSnapshot(): Promise<Snapshot>
  /** История и активные алерты. Backend: GET /api/v1/alerts */
  getAlerts(): Promise<AlertRecord[]>
  /** Состояние связи, источника и модели. Backend: GET /api/v1/status */
  getStatus(): Promise<SystemStatus>
}
