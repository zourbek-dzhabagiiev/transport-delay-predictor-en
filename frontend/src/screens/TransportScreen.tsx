import { Link, useOutletContext } from 'react-router-dom'
import type { ShellContext } from '../layout/AppShell'
import { riskOf, sortByRisk } from '../lib/risk'
import { formatDelay } from '../lib/format'
import { RiskBadge } from '../components/RiskBadge'
import { SkeletonRows } from '../components/States'

/** Экран 05: таблица по ТС. Маршрутов и названий остановок в данных нет, поэтому строки идут по tr_id. */
export function TransportScreen() {
  const { snapshot } = useOutletContext<ShellContext>()
  if (snapshot.status === 'loading') return <SkeletonRows />
  if (snapshot.status === 'error') return <p role="alert">Не удалось загрузить данные.</p>
  if (snapshot.data.vehicles.length === 0) return <p>В этом срезе нет транспорта.</p>
  return (
    <div className="panel table-panel">
      <table className="table">
        <thead>
          <tr><th>ТС</th><th>Целевая остановка</th><th>Ост. в окне</th><th>Отклонение на последней остановке</th><th>Прогноз</th><th>Риск</th></tr>
        </thead>
        <tbody>
          {sortByRisk(snapshot.data.vehicles).map((v) => (
            <tr key={v.trId}>
              <td><Link className="mono row-link" to={`/incident/${v.trId}`}>{v.trId}</Link></td>
              <td>{v.target?.address ?? '—'}</td>
              <td className="mono">{v.route.length}</td>
              <td className="mono">{v.curDevS === null ? '—' : formatDelay(v.curDevS)}</td>
              <td className="mono">{v.forecastS === null ? 'Нет прогноза' : formatDelay(v.forecastS)}</td>
              <td><RiskBadge level={riskOf(v)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
