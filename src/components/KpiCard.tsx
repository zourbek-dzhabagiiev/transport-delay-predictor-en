/** Карточка показателя: подпись, крупное число (Oswald), дельта и мини-график. */
export function KpiCard({ label, value, delta, spark }: { label: string; value: string; delta?: string; spark?: number[] }) {
  return (
    <div className="kpi">
      <div className="kpi__top">
        <span className="caption">{label}</span>
        {delta && <span className="caption">{delta}</span>}
      </div>
      <div className="kpi__body">
        <span className="kpi__value">{value}</span>
        {spark && spark.length > 1 && <Sparkline values={spark} />}
      </div>
    </div>
  )
}

function Sparkline({ values }: { values: number[] }) {
  const w = 80
  const h = 28
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - ((v - min) / span) * h}`).join(' ')
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={pts} fill="none" stroke="var(--ink)" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}
