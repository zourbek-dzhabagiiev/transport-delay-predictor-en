import { Link } from 'react-router-dom'
import { api } from '../data'
import { useAsync } from '../lib/useAsync'
import { riskOf, sortByRisk } from '../lib/risk'
import { formatDelay } from '../lib/format'
import { RiskBadge } from '../components/RiskBadge'
import { SkeletonRows } from '../components/States'

/** Экран 05: таблица по ТС. Маршрутов и названий остановок в данных нет, поэтому строки идут по tr_id. */
export function TransportScreen() {
  const snapshot = useAsync(() => api.getSnapshot())
  if (snapshot.status === 'loading') return <SkeletonRows />
  if (snapshot.status === 'error') return <p role="alert">Не удалось загрузить данные.</p>
  return (
    <div className="panel table-panel">
      <table className="table">
        <thead>
          <tr><th>ТС</th><th>Целевая остановка</th><th>Ост. в окне</th><th>Задержка сейчас</th><th>Прогноз</th><th>Риск</th></tr>
        </thead>
        <tbody>
          {sortByRisk(snapshot.data.vehicles).map((v) => (
            <tr key={v.trId}>
              <td><Link className="mono row-link" to={`/incident/${v.trId}`}>{v.trId}</Link></td>
              <td>{v.target.address}</td>
              <td className="mono">{v.route.length}</td>
              <td className="mono">{formatDelay(v.curDevS)}</td>
              <td className="mono">{formatDelay(v.forecastS)}</td>
              <td><RiskBadge level={riskOf(v)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
