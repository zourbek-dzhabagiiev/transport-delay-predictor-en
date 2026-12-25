import { demoApi } from './demoApi'

const frame = (t: string) => ({ snapshot: { snapshotT: t }, status: { lastUpdateAt: t }, alerts: [{ t }] })
const FILES: Record<string, unknown> = {
  '/demo-data/index.json': { frames: ['2026-03-06 07:30:00', '2026-03-06 07:35:00'] },
  '/demo-data/20260306073000.json': frame('2026-03-06 07:30:00'),
  '/demo-data/20260306073500.json': frame('2026-03-06 07:35:00'),
}

describe('demoApi', () => {
  const fetchFile = vi.fn(async (url: string) =>
    url in FILES ? new Response(JSON.stringify(FILES[url])) : new Response('', { status: 404 }))
  beforeEach(() => { fetchFile.mockClear(); vi.stubGlobal('fetch', fetchFile) })
  afterEach(() => vi.unstubAllGlobals())

  it('returns the first recorded step without a time and the requested one with it', async () => {
    expect((await demoApi.getSnapshot()).snapshotT).toBe('2026-03-06 07:30:00')
    const at = '2026-03-06 07:35:00'
    expect((await demoApi.getSnapshot({ at })).snapshotT).toBe(at)
    expect((await demoApi.getStatus({ at })).lastUpdateAt).toBe(at)
    expect(await demoApi.getAlerts({ at })).toEqual([{ t: at }])
  })

  it('requests no file for a time that was not recorded', async () => {
    await expect(demoApi.getSnapshot({ at: '../../secret' })).rejects.toThrow()
    expect(fetchFile.mock.calls.map(([url]) => url)).toEqual(['/demo-data/index.json'])
  })

  it('does not pass the recording off as the emulator', async () => {
    await expect(demoApi.getSnapshot({ source: 'emulator' })).rejects.toThrow()
    expect(fetchFile).not.toHaveBeenCalled()
  })
})
