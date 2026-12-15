import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import { api } from '../data'
import type { WhatIfRequest } from '../data/api'
import { ScenariosScreen } from './ScenariosScreen'

const context = {
  status: { source: 'history', maeS: 66 },
  snapshot: { status: 'ready', data: { snapshotT: '2026-01-06 03:50:00', vehicles: [{ trId: 1, forecastS: null }, { trId: 2, forecastS: 200 }] } },
}

/** Подставная «модель»: задержка растёт вместе со стоянкой. */
const getWhatIf = async ({ trId, changes }: WhatIfRequest) => ({
  trId, pointT: '2026-01-06 03:50:00', target: { stopId: 's', address: 'Тестовая, 1', lat: null, lon: null, plannedAt: '2026-01-06 04:02:00' },
  inputs: { curDevS: 78, meanSpeedKmh: null, idleS: 30 },
  base: { forecastS: 200, probability: 0.8 },
  changed: { forecastS: 200 + (changes.idleS ?? 30) - 30, probability: 0.8 },
})

describe('ScenariosScreen', () => {
  afterEach(() => vi.restoreAllMocks())

  it('берёт ТС с прогнозом и показывает пересчёт при изменённом входе', async () => {
    const spy = vi.spyOn(api, 'getWhatIf').mockImplementation(getWhatIf)
    const router = createMemoryRouter([{ element: <Outlet context={context} />, children: [{ path: '/', element: <ScenariosScreen /> }] }])
    render(<RouterProvider router={router} />)

    expect(await screen.findByText(/Заполните хотя бы одно поле/)).toBeInTheDocument()
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ trId: 2, at: '2026-01-06 03:50:00', changes: {} }))
    expect(screen.getByText('Сейчас нет данных')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Стоянка за 5 минут, с'), { target: { value: '150' } })
    expect(await screen.findByText(/больше на 2 мин/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Стоянка за 5 минут, с'), { target: { value: '900' } })
    await waitFor(() => expect(screen.getByText(/Нужно число от 0 до 300/)).toBeInTheDocument())
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ changes: {} }))
  })
})
