import { useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { isHttpMode } from '../data'
import { alertIncidentPath } from '../lib/alertIncidentPath'
import type { ShellContext } from '../layout/AppShell'
import { classifyRisk } from '../lib/risk'
import { formatDelay, hhmm } from '../lib/format'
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
    return <EmptyState title="Алерты недоступны" text="Для расчёта алертов нужна модель прогноза." />
  }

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
                <td><Link className="mono row-link" to={alertIncidentPath(a, isHttpMode && status.source === 'history')}>ТС {a.trId}</Link></td>
                <td><RiskBadge level={a.level} /></td>
                <td className="mono">{formatDelay(a.forecastS)}</td>
                <td>{a.pattern ? <span className="tag">{a.pattern}</span> : '—'}</td>
                <td>{a.targetAddress}</td>
                <td>{a.active ? 'Активен' : 'Закрыт'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {alerts.status === 'loading' && snapshot.status !== 'error' && <SkeletonRows />}
        {alerts.status === 'error' && <p role="alert" className="pad">Не удалось загрузить алерты. <Button onClick={alerts.reload}>Повторить</Button></p>}
        {alerts.status === 'ready' && rows.length === 0 && (
          <EmptyState
            title={tab === 'active' ? 'Активных алертов нет' : 'Алертов не найдено'}
            text={risk !== 'all' || query ? 'Измените запрос или сбросьте фильтры.' : 'На выбранное время нет таких предупреждений.'}
            action={tab === 'active'
              ? <Button onClick={() => { setTab('history'); reset() }}>Показать историю алертов</Button>
              : risk !== 'all' || query ? <Button onClick={reset}>Сбросить фильтры</Button> : undefined}
          />
        )}
      </div>
      <div className="pagination">
        <span className="caption">{alerts.status === 'ready' ? `Показано ${slice.length} из ${rows.length}` : '—'}</span>
        <span>
          <Button aria-label="Предыдущая страница" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Назад</Button>
          <span className="caption"> {currentPage + 1} / {pages} </span>
          <Button aria-label="Следующая страница" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>Вперёд</Button>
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
