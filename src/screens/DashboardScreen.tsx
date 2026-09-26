import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { api } from '../data'
import { useAsync } from '../lib/useAsync'
import { riskOf, sortByRisk, RISK_WORD } from '../lib/risk'
import type { RiskLevel } from '../types/domain'
import { formatDelay } from '../lib/format'
import type { ShellContext } from '../layout/AppShell'
import { KpiCard } from '../components/KpiCard'
import { VehicleRow } from '../components/VehicleRow'
import { SkeletonRows } from '../components/States'
import { Toast } from '../components/Toast'
import { MapLegend } from '../features/map/MapLegend'

// Карта грузится лениво: она тяжёлая (WebGL) и не нужна для остальных экранов.
const MapView = lazy(() => import('../features/map/MapView'))

type Filter = 'all' | RiskLevel
const FILTERS: Filter[] = ['all', 'high', 'medium', 'early', 'nodata']

/** Экран 01: KPI, карта с фильтром-счётчиками, список ТС по убыванию риска. */
export function DashboardScreen() {
  const snapshot = useAsync(() => api.getSnapshot())
  const { status } = useOutletContext<ShellContext>()
  const navigate = useNavigate()
  const [filter, setFilter] = useState<Filter>('all')
  const [toastOpen, setToastOpen] = useState(false)

  const vehicles = useMemo(() => (snapshot.status === 'ready' ? snapshot.data.vehicles : []), [snapshot])
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: vehicles.length }
    vehicles.forEach((v) => (c[riskOf(v)] = (c[riskOf(v)] ?? 0) + 1))
    return c
  }, [vehicles])
  const shown = useMemo(() => sortByRisk(vehicles).filter((v) => filter === 'all' || riskOf(v) === filter), [vehicles, filter])
  const modelDown = status.connection === 'modelDown'
  const topRisk = sortByRisk(vehicles).find((v) => riskOf(v) === 'high')
  // демонстрация тоста «новый алерт»: в бою его вызовет событие от backend (WebSocket/SSE)
  useEffect(() => {
    if (!topRisk || modelDown) return
    const t = setTimeout(() => setToastOpen(true), 1500)
    return () => clearTimeout(t)
  }, [topRisk, modelDown])

  return (
    <div className="dashboard">
      <div className="kpi-row">
        <KpiCard label="ТС с прогнозом" value={modelDown ? '—' : `${vehicles.length} из 30`} />
        <KpiCard label="Под наблюдением" value={String((counts.medium ?? 0) + (counts.high ?? 0))} />
        <KpiCard label="Высокий риск" value={String(counts.high ?? 0)} />
        <KpiCard label="Ошибка прогноза, MAE" value={status.maeS === null ? '—' : `${status.maeS} с`} delta={`база ${status.baselineMaeS} с`} />
      </div>
      <div className="main-row">
        <section className="panel map-panel" aria-label="Карта">
          <div className="filters" role="group" aria-label="Фильтр по риску">
            {FILTERS.map((f) => (
              <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'all' ? 'Все' : RISK_WORD[f]} {counts[f] ?? 0}
              </button>
            ))}
          </div>
          <div className="map-wrap">
            <Suspense fallback={<div className="map map--loading" />}>
              <MapView vehicles={shown} onSelect={(id) => navigate(`/incident/${id}`)} />
            </Suspense>
            <MapLegend />
          </div>
        </section>
        <section className="panel list-panel" aria-label="Список ТС">
          <h2>ТС по убыванию риска</h2>
          {snapshot.status === 'loading' && <SkeletonRows count={7} />}
          {snapshot.status === 'error' && <p role="alert">Не удалось загрузить данные.</p>}
          {shown.map((v) => (
            <VehicleRow key={v.trId} vehicle={v} onSelect={(id) => navigate(`/incident/${id}`)} />
          ))}
        </section>
      </div>
      {toastOpen && topRisk && (
        <Toast
          title={`Новый алерт: ТС ${topRisk.trId}`}
          text={`Прогноз задержки ${formatDelay(topRisk.forecastS)} на ост. «${topRisk.target.address}»`}
          actionLabel="Открыть"
          onAction={() => navigate(`/incident/${topRisk.trId}`)}
          onClose={() => setToastOpen(false)}
        />
      )}
    </div>
  )
}
