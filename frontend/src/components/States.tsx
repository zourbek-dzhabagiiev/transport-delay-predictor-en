import type { ReactNode } from 'react'

/** Пустое состояние: что это за место, почему пусто и одно следующее действие. */
export function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <p className="caption">{text}</p>
      {action}
    </div>
  )
}

/** Строки-заглушки на время загрузки. */
export function SkeletonRows({ count = 8 }: { count?: number }) {
  return (
    <div aria-busy="true" aria-label="Загрузка данных">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton-row">
          <span /><span /><span /><span />
        </div>
      ))}
    </div>
  )
}
