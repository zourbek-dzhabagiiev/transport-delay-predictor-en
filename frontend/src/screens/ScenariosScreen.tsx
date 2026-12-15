import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import type { ShellContext } from '../layout/AppShell'
import { api, isHttpMode } from '../data'
import { formatDelay } from '../lib/format'
import { Button } from '../components/Button'
import type { DataSource, ModelForecast, WhatIf, WhatIfChanges, WhatIfInput } from '../types/domain'

const FIELDS: { name: WhatIfInput; label: string; min: number; max: number; show: (value: number) => string }[] = [
  { name: 'curDevS', label: 'Отклонение на последней остановке, с', min: -3600, max: 3600, show: formatDelay },
  { name: 'meanSpeedKmh', label: 'Средняя скорость за 5 минут, км/ч', min: 0, max: 120, show: (v) => `${Math.round(v)} км/ч` },
  { name: 'idleS', label: 'Стоянка за 5 минут, с', min: 0, max: 300, show: (v) => `${Math.round(v)} с` },
]
type Fields = Partial<Record<WhatIfInput, string>>

const parse = (text: string | undefined) => text === undefined || text.trim() === '' ? null : Number(text.replace(',', '.'))
const within = (value: number, field: (typeof FIELDS)[number]) => Number.isFinite(value) && value >= field.min && value <= field.max

/** Ответ модели для выбранного ТС. Пока идёт новый запрос с теми же значениями, остаётся прежний. */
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

const forecastText = (f: ModelForecast) => `${formatDelay(f.forecastS)}, вероятность опоздания ${Math.round(f.probability * 100)}%`

/** Экран 06 (what-if): модель пересчитывает прогноз при изменённых наблюдениях. */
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
  const requested = isHttpMode && vehicle && vehicle.forecastS !== null ? vehicle.trId : null
  const whatIf = useWhatIf(requested, JSON.stringify(changes), status.source, snapshot.status === 'ready' ? snapshot.data.snapshotT : '')

  if (snapshot.status === 'loading') return <p aria-busy="true">Загрузка…</p>
  if (snapshot.status === 'error') return <p>Данные для сценария недоступны.</p>
  if (!vehicle) return <p>В этом срезе нет транспорта.</p>

  const { data } = whatIf
  const changed = Object.keys(changes).length > 0
  const difference = data?.base && data.changed ? Math.round(data.changed.forecastS) - Math.round(data.base.forecastS) : 0
  return (
    <div className="panel scenario">
      <h2>Что если</h2>
      <p>Подставьте другие наблюдения, и модель заново посчитает прогноз. Это оценка модели, а не обещанный эффект.</p>
      <label className="field">
        <span className="caption">ТС</span>
        <select value={vehicle.trId} onChange={(e) => setPicked(Number(e.target.value))}>
          {vehicles.map((v) => <option key={v.trId} value={v.trId}>{v.trId}{v.forecastS === null ? ' (без прогноза)' : ''}</option>)}
        </select>
      </label>
      {!isHttpMode ? <p>В демо на заглушках модели нет. Пересчёт работает при запуске с backend.</p>
        : requested === null || (data && !data.base) ? <p>Для этого ТС сейчас нет прогноза, пересчитывать нечего.</p>
        : <>
          <fieldset className="scenario__inputs">
            <legend>Что изменить</legend>
            {FIELDS.map((field) => {
              const value = parse(fields[field.name])
              const invalid = value !== null && !within(value, field)
              const observed = data?.inputs?.[field.name]
              const hint = `${field.name}-hint`
              return (
                <div key={field.name} className="field">
                  <label className="caption" htmlFor={field.name}>{field.label}</label>
                  <input
                    id={field.name} inputMode="decimal" autoComplete="off" placeholder="как сейчас"
                    aria-invalid={invalid} aria-describedby={hint} value={fields[field.name] ?? ''}
                    onChange={(e) => {
                      setPicked(vehicle.trId)
                      setEdit({ trId: vehicle.trId, fields: { ...fields, [field.name]: e.target.value } })
                    }}
                  />
                  <span id={hint} className="caption">
                    {invalid ? `Нужно число от ${field.min} до ${field.max}. Пока берётся текущее значение.`
                      : observed === undefined ? '' : observed === null ? 'Сейчас нет данных' : `Сейчас ${field.show(observed)}`}
                  </span>
                </div>
              )
            })}
          </fieldset>
          <Button disabled={Object.keys(fields).length === 0} onClick={() => setEdit(undefined)}>Вернуть текущие значения</Button>
          {whatIf.failed ? <p role="alert">Не удалось пересчитать прогноз. <Button onClick={whatIf.retry}>Повторить</Button></p>
            : !data?.base || !data.changed ? <p aria-busy="true">Пересчёт…</p>
            : <div role="status">
              <p>Задержка на «{data.target?.address}», оценка модели:</p>
              <dl className="scenario__result">
                <div><dt>При текущих наблюдениях</dt><dd className="mono">{forecastText(data.base)}</dd></div>
                <div><dt>При ваших значениях</dt><dd className="mono"><strong>{forecastText(data.changed)}</strong></dd></div>
              </dl>
              <p>
                {!changed ? 'Заполните хотя бы одно поле, чтобы увидеть разницу.'
                  : difference === 0 ? 'Прогноз задержки не изменился: на таких значениях модель отвечает так же.'
                  : `Прогноз задержки ${difference > 0 ? 'больше' : 'меньше'} на ${formatDelay(Math.abs(difference)).replace('+', '')}.`}
              </p>
            </div>}
        </>}
      <div className="caption">
        Допущения:
        <ul>
          <li>Остальные входы модели не меняются, хотя в жизни скорость, стоянка и отклонение связаны.</li>
          <li>При другом отклонении заново считается участок до остановки{status.source === 'emulator' ? ' и на ту же величину сдвигается медиана отклонений' : ''}.</li>
          <li>Модель училась предсказывать задержку, а не измерять действия: прогноз может не измениться или сдвинуться в неожиданную сторону.</li>
          {status.maeS !== null && <li>Средняя ошибка прогноза на проверочных данных: {Math.round(status.maeS)} с. Разница меньше этой мало что значит.</li>}
        </ul>
      </div>
      <p className="caption">Эффект резервного ТС, нового интервала и объезда здесь не оценивается: у модели нет таких входов.</p>
    </div>
  )
}
