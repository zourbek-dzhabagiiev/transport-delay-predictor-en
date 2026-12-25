import { render, screen } from '@testing-library/react'

const vehicle = { trId: 7001, forecastS: 200, route: [], locationValid: false, devHistory: [], patterns: [] }
const at = '2026-03-06 07:30:00'

describe('demo without a backend', () => {
  const getWhatIf = vi.fn()

  beforeEach(() => {
    vi.stubEnv('VITE_API_MODE', 'demo')
    vi.stubEnv('BASE_URL', '/repo/')
    vi.resetModules()
    vi.doMock('../data/demoApi', () => ({
      demoApi: {
        getSnapshot: async () => ({ snapshotT: at, nextReplayT: null, isMock: false, vehicles: [vehicle] }),
        getStatus: async () => ({ connection: 'online', source: 'history', lastUpdateAt: at, maeS: 56.7, baselineMaeS: 99 }),
        getAlerts: async () => [],
        getWhatIf,
      },
    }))
  })
  afterEach(() => { vi.unstubAllEnvs(); vi.doUnmock('../data/demoApi') })

  async function open(path: string) {
    window.history.pushState({}, '', path)
    const { default: App } = await import('../App')
    render(<App />)
  }

  it('opens an inner page from a subfolder and says it is a demo', async () => {
    await open('/repo/transport')
    expect(await screen.findByRole('link', { name: '7001' })).toHaveAttribute('href', '/repo/incident/7001')
    expect(screen.getByRole('note')).toHaveTextContent(/synthetic data without a backend/)
    expect(screen.getByRole('button', { name: 'Emulator' })).toBeDisabled()
  })

  it('explains why What if does not recalculate', async () => {
    await open('/repo/scenarios')
    expect(await screen.findByText(/has no backend, so forecasts cannot be recalculated/)).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(getWhatIf).not.toHaveBeenCalled()
  })
})
