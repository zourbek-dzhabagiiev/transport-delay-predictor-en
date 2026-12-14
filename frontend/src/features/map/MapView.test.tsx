import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from '../../components/ErrorBoundary'
import type { Vehicle } from '../../types/domain'
import MapView from './MapView'

const placed = vi.hoisted(() => [] as [number, number][])

// В jsdom нет WebGL, поэтому карта подменена; проверка координат остаётся настоящей.
vi.mock('maplibre-gl', async (importOriginal) => {
  const real = await importOriginal<typeof import('maplibre-gl')>()
  class Map {
    addControl() {}
    once(_: string, done: () => void) { done() }
    getSource() { return undefined }
    addSource(_: string, source: { data: { features: { geometry: { coordinates: [number, number][] } }[] } }) {
      source.data.features.forEach((f) => f.geometry.coordinates.forEach((c) => real.LngLat.convert(c)))
    }
    addLayer() {}
    fitBounds() {}
    jumpTo(options: { center: [number, number] }) { real.LngLat.convert(options.center) }
    remove() {}
  }
  class Marker {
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

afterEach(() => { cleanup(); placed.length = 0 })

describe('MapView', () => {
  it('пропускает точки с невозможными координатами', () => {
    const broken = vehicle(1, 429.5, 37)
    broken.problemPath = [{ lat: 55, lon: 37 }, { lat: 429.5, lon: 37 }, { lat: 55.1, lon: 37.1 }]
    render(<MapView vehicles={[broken, vehicle(2, 55.75, 37.6)]} selectedTrId={1} />)
    expect(placed).toEqual([[37.6, 55.75]])
  })
})

describe('ErrorBoundary', () => {
  it('показывает сообщение вместо упавшей карты и сохраняет остальной экран', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Broken = () => { throw new Error('map failed') }
    render(<><ErrorBoundary message="Карта не отображается."><Broken /></ErrorBoundary><p>Список ТС</p></>)
    expect(screen.getByRole('alert')).toHaveTextContent('Карта не отображается.')
    expect(screen.getByText('Список ТС')).toBeInTheDocument()
    vi.restoreAllMocks()
  })
})
