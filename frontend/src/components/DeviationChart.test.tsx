import { render, screen } from '@testing-library/react'
import { DeviationChart } from './DeviationChart'

describe('DeviationChart', () => {
  it('reads whole seconds to a screen reader', () => {
    render(<DeviationChart history={[{ t: '2026-03-06 07:45:00', devS: 26.6 }]} forecastS={202.95} />)
    expect(screen.getByRole('img')).toHaveAccessibleName('Delay: 27 s at the last stop by GPS, forecast 203 s')
  })
})
