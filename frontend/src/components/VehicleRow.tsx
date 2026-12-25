import type { Vehicle } from '../types/domain'
import { riskOf, RISK_WORD } from '../lib/risk'
import { formatDelay } from '../lib/format'
import { RiskIcon } from './RiskIcon'

/** Vehicle list row. The whole row is a button, so keyboard and screen reader support come free. */
export function VehicleRow({ vehicle, onSelect, selected }: { vehicle: Vehicle; onSelect: (trId: number) => void; selected?: boolean }) {
  const level = riskOf(vehicle)
  const sub =
    !vehicle.locationValid
      ? 'No coordinates'
      : vehicle.forecastS === null
        ? 'No forecast'
        : `${formatDelay(vehicle.forecastS)}${vehicle.target ? ` at ${vehicle.target.address}` : ''}`
  return (
    <button type="button" className={`vrow${selected ? ' vrow--selected' : ''}`} onClick={() => onSelect(vehicle.trId)}>
      <RiskIcon level={level} />
      <span className="vrow__main">
        <span className="vrow__title mono">Vehicle {vehicle.trId}</span>
        <span className="caption vrow__sub">{sub}</span>
      </span>
      <span className={`vrow__word vrow__word--${level}`}>{RISK_WORD[level]}</span>
    </button>
  )
}
