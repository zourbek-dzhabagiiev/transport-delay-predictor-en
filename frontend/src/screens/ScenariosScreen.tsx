import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import type { ShellContext } from '../layout/AppShell'
import { api, isDemo, isHttpMode } from '../data'
import { formatDelay } from '../lib/format'
import { Button } from '../components/Button'
import type { DataSource, ModelForecast, WhatIf, WhatIfChanges, WhatIfInput } from '../types/domain'

const FIELDS: { name: WhatIfInput; label: string; min: number; max: number; show: (value: number) => string }[] = [
  { name: 'curDevS', label: 'Deviation at the last stop, s', min: -3600, max: 3600, show: formatDelay },
  { name: 'meanSpeedKmh', label: 'Average speed over 5 minutes, km/h', min: 0, max: 120, show: (v) => `${Math.round(v)} km/h` },
  { name: 'idleS', label: 'Idle time over 5 minutes, s', min: 0, max: 300, show: (v) => `${Math.round(v)} s` },
]
type Fields = Partial<Record<WhatIfInput, string>>

const parse = (text: string | undefined) => text === undefined || text.trim() === '' ? null : Number(text)
const within = (value: number, field: (typeof FIELDS)[number]) => Number.isFinite(value) && value >= field.min && value <= field.max

/** Model answer for the selected vehicle. It stays while a new request with the same values runs. */
function useWhatIf(trId: number | null, changes: string, source: DataSource, at: string) {
  const [result, setResult] = useState<{ key: string; data?: WhatIf }>()
  const [tick, setTick] = useState(0)
  const key = `${source}:${trId}:${changes}`
  useEffect(() => {
    if (trId === null) return
    const controller = new AbortController()
    api.getWhatIf({
      trId, changes: JSON.parse(changes) as WhatIfChanges, source, at: source === 'history' ? at : undefined,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    }).then(
      (data) => !controller.signal.aborted && setResult({ key, data }),
      () => !controller.signal.aborted && setResult({ key }),
    )
    return () => controller.abort()
  }, [trId, changes, source, at, key, tick])
  const current = trId !== null && result?.key === key ? result : undefined
  return { data: current?.data, failed: current !== undefined && !current.data, retry: () => { setResult(undefined); setTick((n) => n + 1) } }
}

const forecastText = (f: ModelForecast) => `${formatDelay(f.forecastS)}, ${Math.round(f.probability * 100)}% probability of a delay over 2 min`

/** Screen 06 (what-if): the model recalculates the forecast for changed observations. */
export function ScenariosScreen() {
  const { snapshot, status } = useOutletContext<ShellContext>()
  const [picked, setPicked] = useState<number | null>(null)
  const [edit, setEdit] = useState<{ trId: number; fields: Fields }>()
  const vehicles = snapshot.status === 'ready' ? snapshot.data.vehicles : []
  const vehicle = vehicles.find((v) => v.trId === picked) ?? vehicles.find((v) => v.forecastS !== null) ?? vehicles[0]
  const fields = (edit && edit.trId === vehicle?.trId ? edit.fields : {}) satisfies Fields
  const changes: WhatIfChanges = {}
  for (const field of FIELDS) {
    const value = parse(fields[field.name])
    if (value !== null && within(value, field)) changes[field.name] = value
  }
  const requested = isHttpMode && !isDemo && vehicle && vehicle.forecastS !== null ? vehicle.trId : null
  const whatIf = useWhatIf(requested, JSON.stringify(changes), status.source, snapshot.status === 'ready' ? snapshot.data.snapshotT : '')

  if (isDemo) return (
    <div className="panel scenario">
      <h2>What if</h2>
      <p>The online demo has no backend, so forecasts cannot be recalculated. What if works when the project runs with its backend.</p>
    </div>
  )
  if (snapshot.status === 'loading') return <p aria-busy="true">Loading…</p>
  if (snapshot.status === 'error') return <p>Scenario data is unavailable.</p>
  if (!vehicle) return <p>No vehicles in this snapshot.</p>

  const { data } = whatIf
  const changed = Object.keys(changes).length > 0
  const difference = data?.base && data.changed ? Math.round(data.changed.forecastS) - Math.round(data.base.forecastS) : 0
  return (
    <div className="panel scenario">
      <h2>What if</h2>
      <p>Enter different observations and the model recalculates the forecast. This is a model estimate, not a promised effect.</p>
      <label className="field">
        <span className="caption">Vehicle</span>
        <select value={vehicle.trId} onChange={(e) => setPicked(Number(e.target.value))}>
          {vehicles.map((v) => <option key={v.trId} value={v.trId}>{v.trId}{v.forecastS === null ? ' (no forecast)' : ''}</option>)}
        </select>
      </label>
      {!isHttpMode ? <p>The mock demo has no model. Recalculation works with the backend running.</p>
        : requested === null || (data && !data.base) ? <p>This vehicle has no forecast now, so there is nothing to recalculate.</p>
        : <>
          <fieldset className="scenario__inputs">
            <legend>What to change</legend>
            {FIELDS.map((field) => {
              const value = parse(fields[field.name])
              const invalid = value !== null && !within(value, field)
              const observed = data?.inputs?.[field.name]
              const hint = `${field.name}-hint`
              return (
                <div key={field.name} className="field">
                  <label className="caption" htmlFor={field.name}>{field.label}</label>
                  <input
                    id={field.name} inputMode="decimal" autoComplete="off" placeholder="as now"
                    aria-invalid={invalid} aria-describedby={hint} value={fields[field.name] ?? ''}
                    onChange={(e) => {
                      setPicked(vehicle.trId)
                      setEdit({ trId: vehicle.trId, fields: { ...fields, [field.name]: e.target.value } })
                    }}
                  />
                  <span id={hint} className="caption">
                    {invalid ? `Enter a number from ${field.min} to ${field.max}. The current value is used until then.`
                      : observed === undefined ? '' : observed === null ? 'No data now' : `Now ${field.show(observed)}`}
                  </span>
                </div>
              )
            })}
          </fieldset>
          <Button disabled={Object.keys(fields).length === 0} onClick={() => setEdit(undefined)}>Restore current values</Button>
          {whatIf.failed ? <p role="alert">Could not recalculate the forecast. <Button onClick={whatIf.retry}>Try again</Button></p>
            : !data?.base || !data.changed ? <p aria-busy="true">Recalculating…</p>
            : <div role="status">
              <p>Delay at “{data.target?.address}”, model estimate:</p>
              <dl className="scenario__result">
                <div><dt>With current observations</dt><dd className="mono">{forecastText(data.base)}</dd></div>
                <div><dt>With your values</dt><dd className="mono"><strong>{forecastText(data.changed)}</strong></dd></div>
              </dl>
              <p>
                {!changed ? 'Fill in at least one field to see the difference.'
                  : difference === 0 ? 'The delay forecast did not change: the model answers the same for these values.'
                  : `The delay forecast is ${formatDelay(Math.abs(difference)).replace('+', '')} ${difference > 0 ? 'higher' : 'lower'}.`}
              </p>
            </div>}
        </>}
      <div className="caption">
        Assumptions:
        <ul>
          <li>Other model inputs stay the same, though in reality speed, idle time and deviation are linked.</li>
          <li>A different deviation recalculates the leg to the stop{status.source === 'emulator' ? ' and shifts the median deviation by the same amount' : ''}.</li>
          <li>The model learned to predict delay, not to measure actions: the forecast may stay the same or move unexpectedly.</li>
          {status.maeS !== null && <li>Mean forecast error on test data: {Math.round(status.maeS)} s. A smaller difference means little.</li>}
        </ul>
      </div>
      <p className="caption">The effect of a spare vehicle, a new headway or a detour is not estimated: the model has no such inputs.</p>
    </div>
  )
}
