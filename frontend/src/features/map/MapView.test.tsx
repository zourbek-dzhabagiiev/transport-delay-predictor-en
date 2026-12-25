import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from '../../components/ErrorBoundary'
import type { Vehicle } from '../../types/domain'
import MapView from './MapView'

const placed = vi.hoisted(() => [] as [number, number][])
type Feature = { properties: Record<string, unknown>; geometry: { coordinates: [number, number][] } }
const fits = vi.hoisted(() => [] as unknown[])
const elements = vi.hoisted(() => [] as HTMLElement[])
const sources = vi.hoisted(() => ({}) as Record<string, unknown[]>)

// jsdom has no WebGL, so the map is faked; coordinate validation stays real.
vi.mock('maplibre-gl', async (importOriginal) => {
  const real = await importOriginal<typeof import('maplibre-gl')>()
  class Map {
    addControl() {}
    once(_: string, done: () => void) { done() }
    getSource() { return undefined }
    addSource(id: string, source: { data: { features: Feature[] } }) {
      sources[id] = source.data.features
      source.data.features.forEach((f) => f.geometry.coordinates.forEach((c) => real.LngLat.convert(c)))
    }
    addLayer() {}
    fitBounds(_: unknown, options: { padding: unknown }) { fits.push(options.padding) }
    jumpTo(options: { center: [number, number] }) { real.LngLat.convert(options.center) }
    remove() {}
  }
  class Marker {
    constructor(options: { element: HTMLElement }) { elements.push(options.element) }
    setLngLat(position: [number, number]) {
      real.LngLat.convert(position)
      placed.push(position)
      return this
    }
    addTo() { return this }
    remove() {}
  }
  return { ...real, setWorkerUrl: () => {}, Map, Marker, NavigationControl: class {} }
})

const vehicle = (trId: number, lat: number, lon: number): Vehicle => ({
  trId, lat, lon, locationValid: true, heading: 0, speedKmh: 20, pointT: '2026-01-06 03:00:00',
  lastFixAt: null, curDevS: null, forecastS: null, probability: null, target: null, horizonS: null,
  patterns: [], reason: null, problemSegment: null, problemPath: null, recommendation: null,
  devHistory: [], route: [],
})

afterEach(() => { cleanup(); placed.length = 0; fits.length = 0; elements.length = 0; vi.restoreAllMocks() })

describe('MapView', () => {
  it('skips points with impossible coordinates', () => {
    const broken = vehicle(1, 429.5, 37)
    broken.problemPath = [{ lat: 55, lon: 37 }, { lat: 429.5, lon: 37 }, { lat: 55.1, lon: 37.1 }]
    render(<MapView vehicles={[broken, vehicle(2, 55.75, 37.6)]} selectedTrId={1} />)
    expect(placed).toEqual([[37.6, 55.75]])
  })

  it('keeps the overview clear of the legend on a wide map', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(742)
    render(<MapView vehicles={[vehicle(1, 55.75, 37.6)]} />)
    expect(fits).toEqual([{ top: 40, bottom: 40, left: 60, right: 270 }])
  })

  it('stacks riskier vehicles above quieter ones and the selected one on top', () => {
    const forecasts = [400, 200, 0]
    render(<MapView vehicles={forecasts.map((forecastS, i) => ({ ...vehicle(i + 1, 55.75, 37.6), forecastS }))} selectedTrId={3} />)
    const [high, medium, selected] = elements.map((el) => Number(el.style.zIndex))
    expect(high).toBeGreaterThan(medium)
    expect(selected).toBeGreaterThan(high)
  })

  it('colors legs by delay and draws no problem segment without an alert', () => {
    const v = vehicle(1, 55.75, 37.6)
    v.target = { stopId: 's', address: 'C', lat: 55.2, lon: 37.2, plannedAt: '2026-01-06 03:12:00' }
    v.route = [
      { lat: 55, lon: 37, address: 'A' },
      { lat: 55.1, lon: 37.1, address: 'B', delayS: 30 },
      { lat: 55.2, lon: 37.2, address: 'C', delayS: 400, forecast: true },
    ]
    render(<MapView vehicles={[v]} selectedTrId={1} />)
    expect((sources.routes as Feature[]).map((f) => [f.properties.risk, f.properties.forecast])).toEqual([['low', false], ['high', true]])
    expect(sources.problem).toEqual([])
  })
})

describe('ErrorBoundary', () => {
  it('shows a message instead of a crashed map and keeps the rest of the screen', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Broken = () => { throw new Error('map failed') }
    render(<><ErrorBoundary message="The map cannot be shown."><Broken /></ErrorBoundary><p>Vehicle list</p></>)
    expect(screen.getByRole('alert')).toHaveTextContent('The map cannot be shown.')
    expect(screen.getByText('Vehicle list')).toBeInTheDocument()
    vi.restoreAllMocks()
  })
})
