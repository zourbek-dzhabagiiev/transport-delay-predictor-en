import type { ConnectionState } from '../types/domain'

const TEXT: Record<ConnectionState, string> = {
  online: 'Система в сети',
  degraded: 'Связь нестабильна',
  offline: 'Нет связи с эмулятором',
  modelDown: 'Модель недоступна',
}

/** Статус системы в шапке. В норме тихий текст, при проблемах цветная плашка. */
export function ConnectionStatus({ state }: { state: ConnectionState }) {
  return (
    <span className={`conn conn--${state}`} role="status">
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <rect x="2" y="9" width="3" height="5" fill="currentColor" />
        <rect x="6.5" y="6" width="3" height="8" fill="currentColor" opacity={state === 'offline' ? 0.3 : 1} />
        <rect x="11" y="2" width="3" height="12" fill="currentColor" opacity={state === 'online' ? 1 : 0.3} />
      </svg>
      {TEXT[state]}
    </span>
  )
}
