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
  stale_gps: 'No forecast: no reliable coordinates for more than 2 minutes.',
  no_passed_stop: 'No forecast: GPS shows no passed stops yet.',
  no_target: 'No forecast: the timetable has no stop 10–15 minutes ahead.',
  no_signal: 'No forecast: the device has been silent for more than 2 minutes.',
}

/** Screen 02: dimmed map with the incident card (eight fields) on the right. */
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

  if (snapshot.status === 'loading') return <p aria-busy="true">Loading card…</p>
  if (snapshot.status === 'error') return <EmptyState title="Card unavailable" text={at ? 'Could not load the alert snapshot.' : 'Reload the history or go back to the map.'} action={at ? <Button onClick={recorded.reload}>Try again</Button> : <Button onClick={() => navigate('/')}>Back to map</Button>} />
  const data = at !== undefined && forecastUnavailable ? withoutForecast(snapshot.data) : snapshot.data
  const vehicle = data.vehicles.find((v) => String(v.trId) === trId)
  if (!vehicle) return <EmptyState title="Vehicle not found" text="The current snapshot has no such vehicle." action={<Button onClick={() => navigate('/')}>Back to map</Button>} />

  const { forecastS: forecast, probability, target } = vehicle
  const level = riskOf(vehicle)
  return (
    <div className="incident">
      <div className="panel map-panel map-panel--incident">
        <ErrorBoundary key={status.source} message="The map cannot be shown. Incident details are in the card.">
          <Suspense fallback={<div className="map map--loading" />}>
            <MapView vehicles={data.vehicles} selectedTrId={vehicle.trId} dimmed />
          </Suspense>
        </ErrorBoundary>
      </div>
      <aside className="panel incident-card" aria-label={`Incident card, vehicle ${vehicle.trId}`}>
        <div className="incident-card__head">
          <div>
            <h2 className="mono">Vehicle {vehicle.trId}</h2>
          </div>
          <RiskBadge level={level} />
          <Button variant="secondary" aria-label="Close card" onClick={() => navigate(at ? '/alerts' : '/')}>Close</Button>
        </div>
        {at && <p className="caption">Alert snapshot: <time className="mono" dateTime={at.replace(' ', 'T')}>{at}</time></p>}
        {vehicle.liveStatus && vehicle.liveStatus !== 'ready' && <p className="caption">{NO_FORECAST[vehicle.liveStatus]}</p>}
        <dl className="incident-card__facts">
          <div>
            <dt>Target stop</dt>
            <dd>{target ? `“${target.address}”, planned arrival ${hhmm(target.plannedAt)}` : '—'}</dd>
          </div>
          <div>
            <dt>Forecast horizon</dt>
            <dd>{target && vehicle.horizonS !== null ? formatHorizon(vehicle.horizonS) : 'No forecast'}</dd>
          </div>
          <div className="incident-card__pair">
            <div>
              <dt>Probability of a delay over 2 min</dt>
              <dd className={probability === null ? '' : 'incident-card__big'}>{probability === null ? 'No estimate' : `${Math.round(probability * 100)}%`}</dd>
            </div>
            <div>
              <dt>Delay forecast</dt>
              <dd className={forecast === null ? '' : 'incident-card__big'}>{forecast === null ? 'No forecast' : `≈ ${formatDelay(forecast)}`}</dd>
            </div>
          </div>
          <div>
            <dt>Deviation at the last stop</dt>
            <dd>{vehicle.curDevS === null ? 'No deviation data' : formatDelay(vehicle.curDevS)}</dd>
          </div>
          <div>
            <dt>Current position</dt>
            <dd>{vehicle.locationValid
              ? `${vehicle.speedKmh === null ? 'Speed unknown' : `Speed ${Math.round(vehicle.speedKmh)} km/h`}, ${vehicle.heading === null ? 'heading unknown' : `heading ${Math.round(vehicle.heading)}°`}`
              : 'No reliable coordinates'}</dd>
          </div>
        </dl>
        <DeviationChart history={vehicle.devHistory} forecastS={forecast} />
        {vehicle.patterns.length > 0 && (
          <div>
            <p className="caption">Patterns before the delay</p>
            <ul className="tags">{vehicle.patterns.map((p) => <li key={p} className="tag">{p}</li>)}</ul>
          </div>
        )}
        {(vehicle.reason || vehicle.problemSegment || vehicle.recommendation) && <dl className="incident-card__facts">
          <div>
            <dt>{snapshot.data.isMock ? 'Likely cause' : 'What GPS and the timetable show'}</dt>
            <dd>{vehicle.reason ?? 'No patterns found in the telemetry'}</dd>
          </div>
          <div>
            <dt>Problem segment</dt>
            <dd>{vehicle.problemSegment ?? 'not identified'}{vehicle.problemPath && <span className="caption"> (red line on the map)</span>}</dd>
          </div>
          <div>
            <dt>Possible recommendation</dt>
            <dd>{vehicle.recommendation ?? 'No recommendation'}{!snapshot.data.isMock && vehicle.recommendation && <span className="caption"> Nothing was sent to the driver.</span>}</dd>
          </div>
        </dl>}
        {vehicle.factors && vehicle.factors.length > 0 && (
          <table className="factors">
            <caption className="caption">What influenced the model forecast</caption>
            <tbody>
              {vehicle.factors.map((f) => (
                <tr key={f.label}>
                  <th scope="row">{f.label}</th>
                  <td className="mono">{f.effectS > 0 ? '+' : f.effectS < 0 ? '−' : ''}{Math.abs(f.effectS)} s</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {snapshot.data.isMock && <>
          <p className="caption">In the demo, probability, cause and patterns come from simple rules.</p>
          <div className="incident-card__actions">
            <Button variant="primary" onClick={() => setConfirm(true)} disabled={done}>
              {done ? 'Spare vehicle assigned' : 'Send a spare vehicle'}
            </Button>
            <Button onClick={() => navigate('/scenarios')}>Model a scenario</Button>
            <Button variant="ghost" onClick={() => navigate('/')}>Dismiss</Button>
          </div>
        </>}
      </aside>
      {confirm && (
        <Modal title="Send a spare vehicle?" onClose={() => setConfirm(false)}>
          <p className="caption">A spare vehicle will be assigned to the trip of vehicle {vehicle.trId}, and the control room will be notified.</p>
          <div className="modal__actions">
            <Button onClick={() => setConfirm(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => { setConfirm(false); setDone(true) }}>Confirm</Button>
          </div>
        </Modal>
      )}
      {done && <Toast title="Spare vehicle assigned" text={`Vehicle ${vehicle.trId}: the delay forecast will be recalculated in 5 minutes`} actionLabel="Undo" onAction={() => setDone(false)} onClose={() => navigate('/')} />}
    </div>
  )
}
