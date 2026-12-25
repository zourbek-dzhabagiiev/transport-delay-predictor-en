import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { riskOf, sortByRisk, RISK_WORD } from '../lib/risk'
import type { RiskLevel } from '../types/domain'
import type { ShellContext } from '../layout/AppShell'
import { KpiCard } from '../components/KpiCard'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { VehicleRow } from '../components/VehicleRow'
import { SkeletonRows } from '../components/States'
import { MapLegend } from '../features/map/MapLegend'

// Lazy-loaded: the map is heavy (WebGL) and other screens do not need it.
const MapView = lazy(() => import('../features/map/MapView'))

type Filter = 'all' | RiskLevel
const FILTERS: Filter[] = ['all', 'high', 'medium', 'early', 'nodata']
const formatMae = (seconds: number) => seconds.toLocaleString('en-US', { maximumFractionDigits: 2 })

/** Screen 01: KPIs, map with counter filters, vehicle list by descending risk. */
export function DashboardScreen() {
  const { snapshot, status, forecastUnavailable } = useOutletContext<ShellContext>()
  const navigate = useNavigate()
  const openVehicle = useCallback((id: number) => navigate(`/incident/${id}`), [navigate])
  const [selectedFilter, setFilter] = useState<Filter>('all')
  const filter = forecastUnavailable && selectedFilter !== 'nodata' ? 'all' : selectedFilter

  const data = snapshot.status === 'ready' ? snapshot.data : undefined
  const vehicles = useMemo(() => data?.vehicles ?? [], [data])
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: vehicles.length }
    vehicles.forEach((v) => (c[riskOf(v)] = (c[riskOf(v)] ?? 0) + 1))
    return c
  }, [vehicles])
  const shown = useMemo(() => sortByRisk(vehicles).filter((v) => filter === 'all' || riskOf(v) === filter), [vehicles, filter])
  const covered = vehicles.filter((v) => v.forecastS !== null).length

  return (
    <div className="dashboard">
      <div className="kpi-row">
        <KpiCard label="Vehicles with forecast" value={data && !forecastUnavailable ? `${covered} of ${vehicles.length}` : '—'} />
        <KpiCard label="Under watch" value={data && !forecastUnavailable ? String((counts.medium ?? 0) + (counts.high ?? 0)) : '—'} />
        <KpiCard label="High risk" value={data && !forecastUnavailable ? String(counts.high ?? 0) : '—'} />
        <KpiCard
          label={status.maeScope === 'offline' ? `MAE · offline evaluation (${status.maeSplit})` : 'Forecast error, MAE'}
          value={status.maeS === null ? '—' : `${formatMae(status.maeS)} s`}
          delta={status.baselineMaeS === null ? undefined : `baseline ${formatMae(status.baselineMaeS)} s`}
        />
      </div>
      <div className="main-row">
        <section className="panel map-panel" aria-label="Map">
          <div className="filters" role="group" aria-label="Risk filter">
            {FILTERS.map((f) => (
              <button key={f} type="button" className="chip" aria-pressed={filter === f} disabled={forecastUnavailable && f !== 'all' && f !== 'nodata'} onClick={() => setFilter(f)}>
                {f === 'all' ? 'All' : RISK_WORD[f]} {counts[f] ?? 0}
              </button>
            ))}
          </div>
          <div className="map-wrap">
            <ErrorBoundary key={status.source} message="The map cannot be shown. The vehicle list still works.">
              <Suspense fallback={<div className="map map--loading" />}>
                <MapView vehicles={shown} onSelect={openVehicle} />
              </Suspense>
            </ErrorBoundary>
            <MapLegend />
          </div>
        </section>
        <section className="panel list-panel" aria-label="Vehicle list">
          <h2>{forecastUnavailable ? 'Vehicles in snapshot' : 'Vehicles by risk'}</h2>
          {snapshot.status === 'loading' && <SkeletonRows count={7} />}
          {data && shown.length === 0 && <p className="caption">{vehicles.length === 0 ? (status.source === 'emulator' ? 'No vehicles from the emulator yet.' : 'No vehicles in this snapshot.') : 'No vehicles at this risk level.'}</p>}
          {shown.map((v) => (
            <VehicleRow key={v.trId} vehicle={v} onSelect={openVehicle} />
          ))}
        </section>
      </div>
    </div>
  )
}
