import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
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
const formatMae = (seconds: number) => seconds.toLocaleString('ru-RU', { maximumFractionDigits: 2 })

/** Экран 01: KPI, карта с фильтром-счётчиками, список ТС по убыванию риска. */
export function DashboardScreen() {
  const { snapshot, status } = useOutletContext<ShellContext>()
  const navigate = useNavigate()
  const openVehicle = useCallback((id: number) => navigate(`/incident/${id}`), [navigate])
  const [filter, setFilter] = useState<Filter>('all')
  const [toastOpen, setToastOpen] = useState(false)

  const data = snapshot.status === 'ready' ? snapshot.data : undefined
  const modelDown = status.connection === 'modelDown'
  const vehicles = useMemo(() => (data?.vehicles ?? []).map((v) => modelDown
    ? { ...v, forecastS: null, probability: null, target: null, horizonS: null }
    : v), [data, modelDown])
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: vehicles.length }
    vehicles.forEach((v) => (c[riskOf(v)] = (c[riskOf(v)] ?? 0) + 1))
    return c
  }, [vehicles])
  const shown = useMemo(() => sortByRisk(vehicles).filter((v) => filter === 'all' || riskOf(v) === filter), [vehicles, filter])
  const covered = vehicles.filter((v) => v.forecastS !== null).length
  const topRisk = data?.isMock ? sortByRisk(vehicles).find((v) => riskOf(v) === 'high') : undefined
  // демонстрация тоста «новый алерт»: в бою его вызовет событие от backend (WebSocket/SSE)
  useEffect(() => {
    if (!topRisk || modelDown) return
    const t = setTimeout(() => setToastOpen(true), 1500)
    return () => clearTimeout(t)
  }, [topRisk, modelDown])

  return (
    <div className="dashboard">
      <div className="kpi-row">
        <KpiCard label="ТС с прогнозом" value={data ? `${covered} из ${vehicles.length}` : '—'} />
        <KpiCard label="Под наблюдением" value={data ? String((counts.medium ?? 0) + (counts.high ?? 0)) : '—'} />
        <KpiCard label="Высокий риск" value={data ? String(counts.high ?? 0) : '—'} />
        <KpiCard
          label={status.maeScope === 'offline' ? `MAE · офлайн-оценка (${status.maeSplit})` : 'Ошибка прогноза, MAE'}
          value={status.maeS === null ? '—' : `${formatMae(status.maeS)} с`}
          delta={status.baselineMaeS === null ? undefined : `база ${formatMae(status.baselineMaeS)} с`}
        />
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
              <MapView vehicles={shown} onSelect={openVehicle} />
            </Suspense>
            <MapLegend />
          </div>
        </section>
        <section className="panel list-panel" aria-label="Список ТС">
          <h2>ТС по убыванию риска</h2>
          {snapshot.status === 'loading' && <SkeletonRows count={7} />}
          {data && shown.length === 0 && <p className="caption">{vehicles.length === 0 ? 'В этом срезе нет транспорта.' : 'Нет ТС с таким уровнем риска.'}</p>}
          {shown.map((v) => (
            <VehicleRow key={v.trId} vehicle={v} onSelect={openVehicle} />
          ))}
        </section>
      </div>
      {toastOpen && topRisk?.forecastS != null && topRisk.target && (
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
