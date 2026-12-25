import type { RiskLevel } from '../types/domain'
import { RISK_LABEL } from '../lib/risk'
import { RiskIcon } from './RiskIcon'

/**
 * Risk badge: icon and word. "On schedule" and "No data" get no badge,
 * only the icon and text, so the eye goes to problems.
 */
export function RiskBadge({ level }: { level: RiskLevel }) {
  const quiet = level === 'low' || level === 'nodata'
  return (
    <span className={`risk-badge risk-badge--${level}${quiet ? ' risk-badge--quiet' : ''}`}>
      <RiskIcon level={level} />
      <span>{RISK_LABEL[level]}</span>
    </span>
  )
}
