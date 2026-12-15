import type { AlertRecord, DataSource, Snapshot, SystemStatus, WhatIf, WhatIfChanges } from '../types/domain'

export interface SnapshotRequest {
  at?: string
  /** по умолчанию история */
  source?: DataSource
  signal?: AbortSignal
}

export interface WhatIfRequest extends SnapshotRequest {
  trId: number
  changes: WhatIfChanges
}

/**
 * Интерфейс доступа к данным. Экраны знают только про него.
 * Реализации: mockApi.ts (данные из датасета), httpApi.ts (реальный backend).
 * Выбор реализации: src/data/index.ts (переменная окружения VITE_API_MODE).
 */
export interface DispatcherApi {
  /** Текущий срез: все ТС с прогнозом и позицией. Backend: GET /api/v1/snapshot */
  getSnapshot(request?: SnapshotRequest): Promise<Snapshot>
  /** История и активные алерты. Backend: GET /api/v1/alerts */
  getAlerts(request?: SnapshotRequest): Promise<AlertRecord[]>
  /** Состояние связи, источника и модели. Backend: GET /api/v1/status */
  getStatus(request?: SnapshotRequest): Promise<SystemStatus>
  /** Прогноз при изменённых наблюдениях. Backend: GET /api/v1/what-if */
  getWhatIf(request: WhatIfRequest): Promise<WhatIf>
}
