import { lazy, Suspense, useState } from 'react'
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import { api, isHttpMode } from '../data'
import { useAsync } from '../lib/useAsync'
import { withoutForecast } from '../lib/forecastAvailability'
import { riskOf } from '../lib/risk'
import { formatDelay, formatHorizon, hhmm } from '../lib/format'
import type { ShellContext } from '../layout/AppShell'
import type { LiveStatus } from '../types/domain'
import { Button } from '../components/Button'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { Modal } from '../components/Modal'
import { RiskBadge } from '../components/RiskBadge'
import { Toast } from '../components/Toast'
import { EmptyState } from '../components/States'
import { DeviationChart } from '../components/DeviationChart'

const MapView = lazy(() => import('../features/map/MapView'))

const NO_FORECAST: Record<Exclude<LiveStatus, 'ready'>, string> = {
  stale_gps: 'Прогноза нет: больше 2 минут нет достоверных координат.',
  no_passed_stop: 'Прогноза нет: по GPS пока не видно пройденных остановок.',
  no_target: 'Прогноза нет: через 10–15 минут по расписанию нет остановки.',
  no_signal: 'Прогноза нет: устройство молчит больше 2 минут.',
}

/** Экран 02: затемнённая карта и карточка инцидента справа (8 полей из ТЗ). */
export function IncidentScreen() {
  const { trId } = useParams()
  const navigate = useNavigate()
  const { snapshot: current, status, forecastUnavailable, modelDown } = useOutletContext<ShellContext>()
  const [params] = useSearchParams()
  const at = isHttpMode && status.source === 'history' ? params.get('at') ?? undefined : undefined
  const recorded = useAsync(api.getSnapshot, at, modelDown)
  const snapshot = at === undefined ? current : recorded
  const [confirm, setConfirm] = useState(false)
  const [done, setDone] = useState(false)

  if (snapshot.status === 'loading') return <p aria-busy="true">Загрузка карточки…</p>
  if (snapshot.status === 'error') return <EmptyState title="Карточка недоступна" text={at ? 'Не удалось загрузить срез алерта.' : 'Повторите загрузку истории или вернитесь к карте.'} action={at ? <Button onClick={recorded.reload}>Повторить</Button> : <Button onClick={() => navigate('/')}>Вернуться к карте</Button>} />
  const data = at !== undefined && forecastUnavailable ? withoutForecast(snapshot.data) : snapshot.data
  const vehicle = data.vehicles.find((v) => String(v.trId) === trId)
  if (!vehicle) return <EmptyState title="ТС не найдено" text="Такого ТС нет в текущем срезе." action={<Button onClick={() => navigate('/')}>Вернуться к карте</Button>} />

  const { forecastS: forecast, probability, target } = vehicle
  const level = riskOf(vehicle)
  return (
    <div className="incident">
      <div className="panel map-panel map-panel--incident">
        <ErrorBoundary key={status.source} message="Карта не отображается. Данные инцидента показаны в карточке.">
          <Suspense fallback={<div className="map map--loading" />}>
            <MapView vehicles={data.vehicles} selectedTrId={vehicle.trId} dimmed />
          </Suspense>
        </ErrorBoundary>
      </div>
      <aside className="panel incident-card" aria-label={`Карточка инцидента ТС ${vehicle.trId}`}>
        <div className="incident-card__head">
          <div>
            <h2 className="mono">ТС {vehicle.trId}</h2>
          </div>
          <RiskBadge level={level} />
          <Button variant="secondary" aria-label="Закрыть карточку" onClick={() => navigate(at ? '/alerts' : '/')}>Закрыть</Button>
        </div>
        {at && <p className="caption">Срез алерта: <time className="mono" dateTime={at.replace(' ', 'T')}>{at}</time></p>}
        {vehicle.liveStatus && vehicle.liveStatus !== 'ready' && <p className="caption">{NO_FORECAST[vehicle.liveStatus]}</p>}
        <dl className="incident-card__facts">
          <div>
            <dt>Целевая остановка</dt>
            <dd>{target ? `«${target.address}», плановое прибытие ${hhmm(target.plannedAt)}` : '—'}</dd>
          </div>
          <div>
            <dt>Горизонт прогноза</dt>
            <dd>{target && vehicle.horizonS !== null ? formatHorizon(vehicle.horizonS) : 'Нет прогноза'}</dd>
          </div>
          <div className="incident-card__pair">
            <div>
              <dt>Вероятность задержки свыше 2 мин</dt>
              <dd className={probability === null ? '' : 'incident-card__big'}>{probability === null ? 'Нет оценки' : `${Math.round(probability * 100)}%`}</dd>
            </div>
            <div>
              <dt>Прогноз задержки</dt>
              <dd className={forecast === null ? '' : 'incident-card__big'}>{forecast === null ? 'Нет прогноза' : `≈ ${formatDelay(forecast)}`}</dd>
            </div>
          </div>
          <div>
            <dt>Отклонение на последней остановке</dt>
            <dd>{vehicle.curDevS === null ? 'Нет данных об отклонении' : formatDelay(vehicle.curDevS)}</dd>
          </div>
          <div>
            <dt>Текущая позиция</dt>
            <dd>{vehicle.locationValid
              ? `${vehicle.speedKmh === null ? 'Скорость неизвестна' : `Скорость ${Math.round(vehicle.speedKmh)} км/ч`}, ${vehicle.heading === null ? 'курс неизвестен' : `курс ${Math.round(vehicle.heading)}°`}`
              : 'Нет достоверных координат'}</dd>
          </div>
        </dl>
        <DeviationChart history={vehicle.devHistory} forecastS={forecast} />
        {vehicle.patterns.length > 0 && (
          <div>
            <p className="caption">Паттерны перед задержкой</p>
            <ul className="tags">{vehicle.patterns.map((p) => <li key={p} className="tag">{p}</li>)}</ul>
          </div>
        )}
        {(vehicle.reason || vehicle.problemSegment || vehicle.recommendation) && <dl className="incident-card__facts">
          <div>
            <dt>{snapshot.data.isMock ? 'Вероятная причина' : 'Что видно по GPS и плану'}</dt>
            <dd>{vehicle.reason ?? 'Паттернов по телеметрии не найдено'}</dd>
          </div>
          <div>
            <dt>Проблемный участок</dt>
            <dd>{vehicle.problemSegment ?? 'не определён'}{vehicle.problemPath && <span className="caption"> (красная линия на карте)</span>}</dd>
          </div>
          <div>
            <dt>Возможная рекомендация</dt>
            <dd>{vehicle.recommendation ?? 'Нет рекомендации'}{!snapshot.data.isMock && vehicle.recommendation && <span className="caption"> Водителю ничего не отправлялось.</span>}</dd>
          </div>
        </dl>}
        {vehicle.factors && vehicle.factors.length > 0 && (
          <table className="factors">
            <caption className="caption">Что повлияло на прогноз модели</caption>
            <tbody>
              {vehicle.factors.map((f) => (
                <tr key={f.label}>
                  <th scope="row">{f.label}</th>
                  <td className="mono">{f.effectS > 0 ? '+' : f.effectS < 0 ? '−' : ''}{Math.abs(f.effectS)} с</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {snapshot.data.isMock && <>
          <p className="caption">Вероятность, причина и паттерны в демо рассчитаны по простым правилам.</p>
          <div className="incident-card__actions">
            <Button variant="primary" onClick={() => setConfirm(true)} disabled={done}>
              {done ? 'Резервное ТС назначено' : 'Выпустить резервное ТС'}
            </Button>
            <Button onClick={() => navigate('/scenarios')}>Смоделировать сценарий</Button>
            <Button variant="ghost" onClick={() => navigate('/')}>Отклонить</Button>
          </div>
        </>}
      </aside>
      {confirm && (
        <Modal title="Выпустить резервное ТС?" onClose={() => setConfirm(false)}>
          <p className="caption">На рейс ТС {vehicle.trId} будет назначено резервное ТС, диспетчерская получит уведомление.</p>
          <div className="modal__actions">
            <Button onClick={() => setConfirm(false)}>Отмена</Button>
            <Button variant="primary" onClick={() => { setConfirm(false); setDone(true) }}>Подтвердить выпуск</Button>
          </div>
        </Modal>
      )}
      {done && <Toast title="Резервное ТС назначено" text={`ТС ${vehicle.trId}: прогноз задержки будет пересчитан через 5 минут`} actionLabel="Отменить" onAction={() => setDone(false)} onClose={() => navigate('/')} />}
    </div>
  )
}
