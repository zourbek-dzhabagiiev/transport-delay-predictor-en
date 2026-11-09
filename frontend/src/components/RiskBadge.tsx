import type { RiskLevel } from '../types/domain'
import { RISK_LABEL } from '../lib/risk'
import { RiskIcon } from './RiskIcon'

/**
 * Плашка риска: значок + слово. Для «В графике» и «Нет данных» плашки нет,
 * только значок и текст («тишина в норме»: взгляд идёт на проблему).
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
