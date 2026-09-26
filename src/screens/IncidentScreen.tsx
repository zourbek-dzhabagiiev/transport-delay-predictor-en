import { lazy, Suspense, useState } from 'react'
import { useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { api } from '../data'
import { useAsync } from '../lib/useAsync'
import { riskOf } from '../lib/risk'
import { formatDelay, hhmm } from '../lib/format'
import type { ShellContext } from '../layout/AppShell'
import { Button } from '../components/Button'
import { Modal } from '../components/Modal'
import { RiskBadge } from '../components/RiskBadge'
import { Toast } from '../components/Toast'
import { EmptyState } from '../components/States'
import { DeviationChart } from '../components/DeviationChart'

const MapView = lazy(() => import('../features/map/MapView'))

/** Экран 02: затемнённая карта и карточка инцидента справа (8 полей из ТЗ). */
export function IncidentScreen() {
  const { trId } = useParams()
  const navigate = useNavigate()
  const { status } = useOutletContext<ShellContext>()
  const snapshot = useAsync(() => api.getSnapshot())
  const [confirm, setConfirm] = useState(false)
  const [done, setDone] = useState(false)

  if (snapshot.status !== 'ready') return <p aria-busy="true">Загрузка карточки…</p>
  const vehicle = snapshot.data.vehicles.find((v) => String(v.trId) === trId)
  if (!vehicle) return <EmptyState title="ТС не найдено" text="Такого ТС нет в текущем срезе." action={<Button onClick={() => navigate('/')}>Вернуться к карте</Button>} />

  const level = riskOf(vehicle)
  const modelDown = status.connection === 'modelDown'
  return (
    <div className="incident">
      <div className="panel map-panel map-panel--incident">
        <Suspense fallback={<div className="map map--loading" />}>
          <MapView vehicles={snapshot.data.vehicles} selectedTrId={vehicle.trId} dimmed />
        </Suspense>
      </div>
      <aside className="panel incident-card" aria-label={`Карточка инцидента ТС ${vehicle.trId}`}>
        <div className="incident-card__head">
          <div>
            <h2 className="mono">ТС {vehicle.trId}</h2>
            <p className="caption">Плановый рейс {snapshot.data.snapshotT.slice(0, 10)}</p>
          </div>
          <RiskBadge level={level} />
          <Button variant="secondary" aria-label="Закрыть карточку" onClick={() => navigate('/')}>Закрыть</Button>
        </div>
        <dl className="incident-card__facts">
          <div>
            <dt>Целевая остановка</dt>
            <dd>«{vehicle.target.address}», плановое прибытие {hhmm(vehicle.target.plannedAt)}</dd>
          </div>
          <div className="incident-card__pair">
            <div>
              <dt>Вероятность задержки</dt>
              <dd className="incident-card__big">{modelDown ? '—' : `${Math.round(vehicle.probability * 100)}%`}</dd>
            </div>
            <div>
              <dt>Прогноз задержки</dt>
              <dd className="incident-card__big">{modelDown ? 'нет прогноза' : `≈ ${formatDelay(vehicle.forecastS)}`}</dd>
            </div>
          </div>
          <div>
            <dt>Задержка сейчас</dt>
            <dd>{formatDelay(vehicle.curDevS)} на последней остановке</dd>
          </div>
          <div>
            <dt>Текущая позиция</dt>
            <dd>{vehicle.locationValid ? `скорость ${Math.round(vehicle.speedKmh ?? 0)} км/ч, курс ${Math.round(vehicle.heading ?? 0)}°` : 'нет достоверных координат'}</dd>
          </div>
        </dl>
        <DeviationChart history={vehicle.devHistory} forecastS={modelDown ? null : vehicle.forecastS} />
        {vehicle.patterns.length > 0 && (
          <div>
            <p className="caption">Паттерны перед сбоем</p>
            <ul className="tags">{vehicle.patterns.map((p) => <li key={p} className="tag">{p}</li>)}</ul>
          </div>
        )}
        <dl className="incident-card__facts">
          <div>
            <dt>Вероятная причина</dt>
            <dd>{vehicle.reason}</dd>
          </div>
          <div>
            <dt>Проблемный участок</dt>
            <dd>{vehicle.problemSegment ?? 'не определён'}</dd>
          </div>
          <div>
            <dt>Рекомендация диспетчеру</dt>
            <dd>{vehicle.recommendation}</dd>
          </div>
        </dl>
        <p className="caption">Причина, паттерны и вероятность в этой версии рассчитаны по простым правилам. Когда появится ML-модуль, эти поля придут от него (см. docs/api-contract.md).</p>
        <div className="incident-card__actions">
          <Button variant="primary" onClick={() => setConfirm(true)} disabled={done}>
            {done ? 'Резервное ТС назначено' : 'Выпустить резервное ТС'}
          </Button>
          <Button onClick={() => navigate('/scenarios')}>Смоделировать сценарий</Button>
          <Button variant="ghost" onClick={() => navigate('/')}>Отклонить</Button>
        </div>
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
