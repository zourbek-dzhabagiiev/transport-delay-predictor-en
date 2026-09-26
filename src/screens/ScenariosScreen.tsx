import { useState } from 'react'
import { api } from '../data'
import { useAsync } from '../lib/useAsync'
import { formatDelay } from '../lib/format'
import { Button } from '../components/Button'
import { Toast } from '../components/Toast'

/**
 * Экран 06 (what-if). Расчёт здесь ИЛЛЮСТРАТИВНЫЙ: настоящую оценку эффекта даст модель влияния
 * (ML/backend). Пока эффект = фиксированное снижение задержки, подписано «не гарантия».
 */
const MEASURES = [
  { id: 'reserve', label: 'Выпустить резервное ТС', effectS: -240 },
  { id: 'interval', label: 'Скорректировать интервал', effectS: -120 },
  { id: 'detour', label: 'Объезд проблемного участка', effectS: -180 },
] as const

export function ScenariosScreen() {
  const snapshot = useAsync(() => api.getSnapshot())
  const [trId, setTrId] = useState<number | null>(null)
  const [applied, setApplied] = useState(false)
  const [measure, setMeasure] = useState<(typeof MEASURES)[number]['id']>('reserve')
  if (snapshot.status !== 'ready') return <p aria-busy="true">Загрузка…</p>
  const vehicle = snapshot.data.vehicles.find((v) => v.trId === (trId ?? snapshot.data.vehicles[0].trId)) ?? snapshot.data.vehicles[0]
  const effect = MEASURES.find((m) => m.id === measure)!.effectS
  const after = Math.max(0, vehicle.forecastS + effect)
  return (
    <div className="panel scenario">
      <h2>Сценарий «что если»</h2>
      <label className="field">
        <span className="caption">ТС</span>
        <select value={vehicle.trId} onChange={(e) => setTrId(Number(e.target.value))}>
          {snapshot.data.vehicles.map((v) => <option key={v.trId} value={v.trId}>{v.trId}</option>)}
        </select>
      </label>
      <label className="field">
        <span className="caption">Мера</span>
        <select value={measure} onChange={(e) => setMeasure(e.target.value as typeof measure)}>
          {MEASURES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </label>
      <p>Задержка на «{vehicle.target.address}»: <strong className="mono">{formatDelay(vehicle.forecastS)}</strong> → <strong className="mono">{formatDelay(after)}</strong></p>
      <p className="caption">Иллюстративная оценка, не гарантия. Настоящий расчёт даст модель влияния.</p>
      <Button variant="primary" onClick={() => setApplied(true)}>Применить сценарий</Button>
      {applied && <Toast title="Сценарий применён" text="Иллюстративно: в этой версии решение диспетчеру не отправляется." onClose={() => setApplied(false)} />}
    </div>
  )
}
