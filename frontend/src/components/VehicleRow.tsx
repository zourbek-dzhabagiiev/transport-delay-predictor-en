import type { Vehicle } from '../types/domain'
import { riskOf, RISK_WORD } from '../lib/risk'
import { formatDelay } from '../lib/format'
import { RiskIcon } from './RiskIcon'

/** Строка списка ТС. Вся строка это кнопка (клавиатура и скринридер получают её бесплатно). */
export function VehicleRow({ vehicle, onSelect, selected }: { vehicle: Vehicle; onSelect: (trId: number) => void; selected?: boolean }) {
  const level = riskOf(vehicle)
  const sub =
    !vehicle.locationValid
      ? 'Нет координат'
      : vehicle.forecastS === null
        ? 'Нет прогноза'
        : `${formatDelay(vehicle.forecastS)}${vehicle.target ? ` на ост. «${vehicle.target.address}»` : ''}`
  return (
    <button type="button" className={`vrow${selected ? ' vrow--selected' : ''}`} onClick={() => onSelect(vehicle.trId)}>
      <RiskIcon level={level} />
      <span className="vrow__main">
        <span className="vrow__title mono">ТС {vehicle.trId}</span>
        <span className="caption vrow__sub">{sub}</span>
      </span>
      <span className={`vrow__word vrow__word--${level}`}>{RISK_WORD[level]}</span>
    </button>
  )
}
