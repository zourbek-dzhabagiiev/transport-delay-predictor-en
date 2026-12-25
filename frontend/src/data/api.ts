import type { AlertRecord, DataSource, Snapshot, SystemStatus, WhatIf, WhatIfChanges } from '../types/domain'

export interface SnapshotRequest {
  at?: string
  /** history by default */
  source?: DataSource
  signal?: AbortSignal
}

export interface WhatIfRequest extends SnapshotRequest {
  trId: number
  changes: WhatIfChanges
}

/**
 * Data access interface, the only thing screens know about.
 * Implementations: mockApi.ts (dataset data), httpApi.ts (real backend).
 * src/data/index.ts picks one by the VITE_API_MODE environment variable.
 */
export interface DispatcherApi {
  /** Current snapshot: all vehicles with forecast and position. Backend: GET /api/v1/snapshot */
  getSnapshot(request?: SnapshotRequest): Promise<Snapshot>
  /** Alert history and active alerts. Backend: GET /api/v1/alerts */
  getAlerts(request?: SnapshotRequest): Promise<AlertRecord[]>
  /** State of the connection, source and model. Backend: GET /api/v1/status */
  getStatus(request?: SnapshotRequest): Promise<SystemStatus>
  /** Forecast for changed observations. Backend: GET /api/v1/what-if */
  getWhatIf(request: WhatIfRequest): Promise<WhatIf>
}
