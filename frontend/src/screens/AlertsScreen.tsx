import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../data'
import { useAsync } from '../lib/useAsync'
import { classifyRisk } from '../lib/risk'
import { formatDelay, hhmm } from '../lib/format'
import type { RiskLevel } from '../types/domain'
import { RiskBadge } from '../components/RiskBadge'
import { Button } from '../components/Button'
import { EmptyState, SkeletonRows } from '../components/States'

const PAGE_SIZE = 8
const ACTIVE_WINDOW_MIN = 60

/** "YYYY-MM-DD HH:MM:SS" -> минуты от полуночи (для сравнения времени в пределах суток) */
const minutes = (t: string) => Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16))

/**
 * Экран 03: вкладки «Активные» / «История», фильтры, поиск по номеру ТС, пагинация.
 * Активный алерт = не «в графике» и не старше часа относительно последнего события.
 */
export function AlertsScreen() {
  const alerts = useAsync(() => api.getAlerts())
  const [tab, setTab] = useState<'active' | 'history'>('active')
  const [risk, setRisk] = useState<'all' | RiskLevel>('all')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)

  const rows = useMemo(() => {
    if (alerts.status !== 'ready' || alerts.data.length === 0) return []
    const now = Math.max(...alerts.data.map((a) => minutes(a.t)))
    const q = query.trim()
    return alerts.data
      .map((a) => ({ ...a, level: classifyRisk(a.forecastS, true), active: now - minutes(a.t) <= ACTIVE_WINDOW_MIN }))
      .filter((a) => a.level !== 'low')
      .filter((a) => (tab === 'active' ? a.active : true))
      .filter((a) => risk === 'all' || a.level === risk)
      .filter((a) => q === '' || String(a.trId).includes(q))
  }, [alerts, tab, risk, query])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const slice = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
  const reset = () => { setRisk('all'); setQuery(''); setPage(0) }

  return (
    <div className="alerts">
      <div className="toolbar">
        <div className="tabs" role="group" aria-label="Тип алертов">
          {(['active', 'history'] as const).map((t) => (
            <button key={t} type="button" aria-pressed={tab === t} className="chip" onClick={() => { setTab(t); setPage(0) }}>
              {t === 'active' ? 'Активные' : 'История'}
            </button>
          ))}
        </div>
        <Button onClick={() => exportCsv(rows)} disabled={rows.length === 0}>Экспортировать в CSV</Button>
      </div>
      <div className="toolbar">
        <div className="filters" role="group" aria-label="Фильтр по риску">
          {(['all', 'high', 'medium', 'early'] as const).map((r) => (
            <button key={r} type="button" className="chip" aria-pressed={risk === r} onClick={() => { setRisk(r); setPage(0) }}>
              {{ all: 'Все', high: 'Высокий', medium: 'Средний', early: 'Раньше' }[r]}
            </button>
          ))}
        </div>
        <label className="search">
          <span className="visually-hidden">Найти ТС по номеру</span>
          {/* только цифры и не длиннее 8 знаков; значение живёт в состоянии React и в HTML не вставляется */}
          <input type="search" inputMode="numeric" placeholder="Найти ТС по номеру" value={query} maxLength={8} onChange={(e) => { setQuery(e.target.value.replace(/\D/g, '')); setPage(0) }} />
        </label>
      </div>
      <div className="panel table-panel">
        <table className="table">
          <thead>
            <tr><th>Время</th><th>ТС</th><th>Риск</th><th>Прогноз</th><th>Паттерн</th><th>Остановка</th><th>Статус</th></tr>
          </thead>
          <tbody>
            {slice.map((a) => (
              <tr key={a.id}>
                <td className="mono">{hhmm(a.t)}</td>
                <td><Link className="mono row-link" to={`/incident/${a.trId}`}>ТС {a.trId}</Link></td>
                <td><RiskBadge level={a.level} /></td>
                <td className="mono">{formatDelay(a.forecastS)}</td>
                <td>{a.pattern ? <span className="tag">{a.pattern}</span> : '—'}</td>
                <td>{a.targetAddress}</td>
                <td>{a.active ? 'Активен' : 'Закрыт'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {alerts.status === 'loading' && <SkeletonRows />}
        {alerts.status === 'error' && <p role="alert" className="pad">Не удалось загрузить алерты. <Button onClick={alerts.reload}>Повторить</Button></p>}
        {alerts.status === 'ready' && rows.length === 0 && (
          <EmptyState
            title={tab === 'active' ? 'Активных алертов нет' : 'Алертов не найдено'}
            text={tab === 'active' ? 'Все ТС идут по графику. Прогнозы обновляются каждые 5 минут.' : 'Измените ТС, риск или сбросьте фильтры.'}
            action={<Button onClick={() => { setTab('history'); reset() }}>Показать историю алертов</Button>}
          />
        )}
      </div>
      <div className="pagination">
        <span className="caption">Показано {slice.length} из {rows.length}, обновляется каждые 5 минут</span>
        <span>
          <Button aria-label="Предыдущая страница" disabled={page === 0} onClick={() => setPage(page - 1)}>Назад</Button>
          <span className="caption"> {page + 1} / {pages} </span>
          <Button aria-label="Следующая страница" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Вперёд</Button>
        </span>
      </div>
    </div>
  )
}

/** CSV из текущей выборки. Значения начинающиеся с = + - @ экранируются (защита от CSV-инъекции в Excel). */
function exportCsv(rows: { t: string; trId: number; forecastS: number; pattern: string; targetAddress: string }[]) {
  const safe = (v: string | number) => {
    const t = String(v).replace(/"/g, '""')
    return `"${/^[=+\-@]/.test(t) ? "'" + t : t}"`
  }
  const lines = ['Время;ТС;Прогноз, с;Паттерн;Остановка', ...rows.map((r) => [r.t, r.trId, r.forecastS, r.pattern, r.targetAddress].map(safe).join(';'))]
  const url = URL.createObjectURL(new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'alerts.csv'
  a.click()
  URL.revokeObjectURL(url)
}
