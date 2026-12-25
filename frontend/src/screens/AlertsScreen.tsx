import { useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { isHttpMode } from '../data'
import { alertIncidentPath } from '../lib/alertIncidentPath'
import type { ShellContext } from '../layout/AppShell'
import { classifyRisk } from '../lib/risk'
import { formatDelay, hhmm } from '../lib/format'
import { alertsCsv } from '../lib/alertsCsv'
import type { RiskLevel } from '../types/domain'
import { RiskBadge } from '../components/RiskBadge'
import { Button } from '../components/Button'
import { EmptyState, SkeletonRows } from '../components/States'

const PAGE_SIZE = 8
export function AlertsScreen() {
  const { alerts, snapshot, status, modelDown } = useOutletContext<ShellContext>()
  const [tab, setTab] = useState<'active' | 'history'>('active')
  const [risk, setRisk] = useState<'all' | RiskLevel>('all')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)

  const rows = useMemo(() => {
    if (alerts.status !== 'ready' || alerts.data.length === 0) return []
    const q = query.trim()
    return alerts.data
      .map((a) => ({ ...a, level: classifyRisk(a.forecastS, true) }))
      .filter((a) => a.level !== 'low')
      .filter((a) => (tab === 'active' ? a.active : true))
      .filter((a) => risk === 'all' || a.level === risk)
      .filter((a) => q === '' || String(a.trId).includes(q))
  }, [alerts, tab, risk, query])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const currentPage = Math.min(page, pages - 1)
  const slice = rows.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE)
  const reset = () => { setRisk('all'); setQuery(''); setPage(0) }
  if (isHttpMode && modelDown) {
    return <EmptyState title="Alerts unavailable" text="Alerts need the forecast model." />
  }

  return (
    <div className="alerts">
      <div className="toolbar">
        <div className="tabs" role="group" aria-label="Alert type">
          {(['active', 'history'] as const).map((t) => (
            <button key={t} type="button" aria-pressed={tab === t} className="chip" onClick={() => { setTab(t); setPage(0) }}>
              {t === 'active' ? 'Active' : 'History'}
            </button>
          ))}
        </div>
        <Button onClick={() => exportCsv(rows)} disabled={rows.length === 0}>Export to CSV</Button>
      </div>
      <div className="toolbar">
        <div className="filters" role="group" aria-label="Risk filter">
          {(['all', 'high', 'medium', 'early'] as const).map((r) => (
            <button key={r} type="button" className="chip" aria-pressed={risk === r} onClick={() => { setRisk(r); setPage(0) }}>
              {{ all: 'All', high: 'High', medium: 'Medium', early: 'Early' }[r]}
            </button>
          ))}
        </div>
        <label className="search">
          <span className="visually-hidden">Find a vehicle by number</span>
          {/* digits only, 8 at most; the value stays in React state and is never inserted as HTML */}
          <input type="search" inputMode="numeric" placeholder="Find a vehicle by number" value={query} maxLength={8} onChange={(e) => { setQuery(e.target.value.replace(/\D/g, '')); setPage(0) }} />
        </label>
      </div>
      <div className="panel table-panel">
        <table className="table">
          <thead>
            <tr><th>Time</th><th>Vehicle</th><th>Risk</th><th>Forecast</th><th>Pattern</th><th>Stop</th><th>Status</th></tr>
          </thead>
          <tbody>
            {slice.map((a) => (
              <tr key={a.id}>
                <td className="mono">{hhmm(a.t)}</td>
                <td><Link className="mono row-link" to={alertIncidentPath(a, isHttpMode && status.source === 'history')}>{a.trId}</Link></td>
                <td><RiskBadge level={a.level} /></td>
                <td className="mono">{formatDelay(a.forecastS)}</td>
                <td>{a.pattern ? <span className="tag">{a.pattern}</span> : '—'}</td>
                <td>{a.targetAddress}</td>
                <td>{a.active ? 'Active' : 'Closed'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {alerts.status === 'loading' && snapshot.status !== 'error' && <SkeletonRows />}
        {alerts.status === 'error' && <p role="alert" className="pad">Could not load alerts. <Button onClick={alerts.reload}>Try again</Button></p>}
        {alerts.status === 'ready' && rows.length === 0 && (
          <EmptyState
            title={tab === 'active' ? 'No active alerts' : 'No alerts found'}
            text={risk !== 'all' || query ? 'Change the search or reset the filters.' : 'No such warnings at the selected time.'}
            action={tab === 'active'
              ? <Button onClick={() => { setTab('history'); reset() }}>Show alert history</Button>
              : risk !== 'all' || query ? <Button onClick={reset}>Reset filters</Button> : undefined}
          />
        )}
      </div>
      <div className="pagination">
        <span className="caption">{alerts.status === 'ready' ? `Showing ${slice.length} of ${rows.length}` : '—'}</span>
        <span>
          <Button aria-label="Previous page" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Back</Button>
          <span className="caption"> {currentPage + 1} / {pages} </span>
          <Button aria-label="Next page" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>Next</Button>
        </span>
      </div>
    </div>
  )
}

function exportCsv(rows: Parameters<typeof alertsCsv>[0]) {
  const url = URL.createObjectURL(new Blob([alertsCsv(rows)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'alerts.csv'
  a.click()
  URL.revokeObjectURL(url)
}
