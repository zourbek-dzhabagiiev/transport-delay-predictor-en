import type { ReactNode } from 'react'

/** Empty state: what this place is, why it is empty and one next action. */
export function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <p className="caption">{text}</p>
      {action}
    </div>
  )
}

/** Placeholder rows while loading. */
export function SkeletonRows({ count = 8 }: { count?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading data">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton-row">
          <span /><span /><span /><span />
        </div>
      ))}
    </div>
  )
}
