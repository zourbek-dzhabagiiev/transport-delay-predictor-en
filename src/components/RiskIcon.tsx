import type { RiskLevel } from '../types/domain'

/**
 * Значок риска. Форма разная у каждого уровня, поэтому уровень читается и без цвета:
 * высокий = треугольник с «!», средний = ромб, в графике = квадрат с галочкой,
 * раньше графика = шестиугольник со стрелкой вниз, нет данных = пунктирный квадрат.
 */
const COLOR: Record<RiskLevel, string> = {
  high: 'var(--risk-high)',
  medium: 'var(--risk-medium)',
  low: 'var(--risk-low)',
  early: 'var(--risk-early)',
  nodata: 'var(--risk-nodata)',
}

export function RiskIcon({ level, size = 16 }: { level: RiskLevel; size?: number }) {
  const c = COLOR[level]
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      {level === 'high' && (
        <>
          <path d="M8 1.5 15 14H1z" fill={c} />
          <path d="M8 6v4" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="8" cy="12" r="0.9" fill="#fff" />
        </>
      )}
      {level === 'medium' && (
        <>
          <path d="M8 1 15 8 8 15 1 8z" fill={c} />
          <path d="M5 8h6" stroke="#111" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {level === 'low' && (
        <>
          <rect x="1.5" y="1.5" width="13" height="13" rx="2" fill={c} />
          <path d="m4.8 8.2 2.2 2.2 4.2-4.6" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {level === 'early' && (
        <>
          <path d="M5 1.5h6L14.5 8 11 14.5H5L1.5 8z" fill={c} />
          <path d="M8 4.8v5.4m-2.2-2 2.2 2.2 2.2-2.2" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {level === 'nodata' && (
        <rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke={c} strokeWidth="1.6" strokeDasharray="3 2" />
      )}
    </svg>
  )
}
