import { Link, useOutletContext } from 'react-router-dom'
import type { ShellContext } from '../layout/AppShell'
import { riskOf, sortByRisk } from '../lib/risk'
import { formatDelay } from '../lib/format'
import { RiskBadge } from '../components/RiskBadge'
import { SkeletonRows } from '../components/States'

/** Screen 05: vehicle table. The data has no route or stop names, so rows are keyed by tr_id. */
export function TransportScreen() {
  const { snapshot } = useOutletContext<ShellContext>()
  if (snapshot.status === 'loading') return <SkeletonRows />
  if (snapshot.status === 'error') return <p role="alert">Could not load data.</p>
  if (snapshot.data.vehicles.length === 0) return <p>No vehicles in this snapshot.</p>
  return (
    <div className="panel table-panel">
      <table className="table">
        <thead>
          <tr><th>Vehicle</th><th>Target stop</th><th>Stops in window</th><th>Deviation at the last stop</th><th>Forecast</th><th>Risk</th></tr>
        </thead>
        <tbody>
          {sortByRisk(snapshot.data.vehicles).map((v) => (
            <tr key={v.trId}>
              <td><Link className="mono row-link" to={`/incident/${v.trId}`}>{v.trId}</Link></td>
              <td>{v.target?.address ?? '—'}</td>
              <td className="mono">{v.route.length}</td>
              <td className="mono">{v.curDevS === null ? '—' : formatDelay(v.curDevS)}</td>
              <td className="mono">{v.forecastS === null ? 'No forecast' : formatDelay(v.forecastS)}</td>
              <td><RiskBadge level={riskOf(v)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
