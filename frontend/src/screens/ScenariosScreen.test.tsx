import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import { api } from '../data'
import type { WhatIfRequest } from '../data/api'
import { ScenariosScreen } from './ScenariosScreen'

const context = {
  status: { source: 'history', maeS: 66 },
  snapshot: { status: 'ready', data: { snapshotT: '2026-01-06 03:50:00', vehicles: [{ trId: 1, forecastS: null }, { trId: 2, forecastS: 200 }] } },
}

/** Fake model: the delay grows with the idle time. */
const getWhatIf = async ({ trId, changes }: WhatIfRequest) => ({
  trId, pointT: '2026-01-06 03:50:00', target: { stopId: 's', address: 'Test Street, 1', lat: null, lon: null, plannedAt: '2026-01-06 04:02:00' },
  inputs: { curDevS: 78, meanSpeedKmh: null, idleS: 30 },
  base: { forecastS: 200, probability: 0.8 },
  changed: { forecastS: 200 + (changes.idleS ?? 30) - 30, probability: 0.8 },
})

describe('ScenariosScreen', () => {
  afterEach(() => vi.restoreAllMocks())

  it('picks a vehicle with a forecast and recalculates on a changed input', async () => {
    const spy = vi.spyOn(api, 'getWhatIf').mockImplementation(getWhatIf)
    const router = createMemoryRouter([{ element: <Outlet context={context} />, children: [{ path: '/', element: <ScenariosScreen /> }] }])
    render(<RouterProvider router={router} />)

    expect(await screen.findByText(/Fill in at least one field/)).toBeInTheDocument()
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ trId: 2, at: '2026-01-06 03:50:00', changes: {} }))
    expect(screen.getByText('No data now')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Idle time over 5 minutes, s'), { target: { value: '150' } })
    expect(await screen.findByText(/2 min higher/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Idle time over 5 minutes, s'), { target: { value: '900' } })
    await waitFor(() => expect(screen.getByText(/Enter a number from 0 to 300/)).toBeInTheDocument())
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ changes: {} }))

    fireEvent.change(screen.getByLabelText('Deviation at the last stop, s'), { target: { value: '1,200' } })
    expect(screen.getByText(/Enter a number from -3600 to 3600/)).toBeInTheDocument()
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ changes: {} })))
    expect(spy.mock.calls.every(([request]) => request.changes.curDevS === undefined)).toBe(true)
  })
})
