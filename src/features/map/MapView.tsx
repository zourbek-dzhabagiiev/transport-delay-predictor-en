import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// Воркер MapLibre грузим как отдельный файл со своего origin (а не из blob:), так работает строгий CSP.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

maplibregl.setWorkerUrl(workerUrl)
import type { RiskLevel, Vehicle } from '../../types/domain'
import { riskOf } from '../../lib/risk'
import { formatDeltaLabel } from './labels'

/**
 * Карта на MapLibre GL. Подложка подключается через ОДНУ переменную VITE_MAP_TILES_URL
 * (растровые тайлы вида https://.../{z}/{x}/{y}.png). Без неё рисуется пустая подложка цвета
 * холста: маршруты и маркеры всё равно видны. Чтобы заменить MapLibre на Яндекс Карты или 2ГИС,
 * достаточно переписать этот компонент, его интерфейс (props) менять не нужно.
 * Не забудьте добавить домен тайлов в connect-src и img-src в index.html (CSP).
 *
 * TODO (см. docs/basemap-plan.md): заменить демо-подложку OSM на собственную векторную подложку Москвы
 * в формате PMTiles, покрашенную под палитру «Эмаль». Тогда внешние тайл-серверы больше не нужны.
 */
interface Props {
  vehicles: Vehicle[]
  selectedTrId?: number | null
  onSelect?: (trId: number) => void
  /** затемнённая карта под карточкой инцидента */
  dimmed?: boolean
}

const RISK_COLOR: Record<RiskLevel, string> = {
  high: '#c8102e',
  medium: '#b38300',
  low: '#0a8a6a',
  early: '#6f4fd0',
  nodata: '#7886a0',
}

const DEFAULT_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

function buildStyle(): StyleSpecification {
  // По умолчанию демо-подложка OpenStreetMap: только для разработки и демо (политика OSM запрещает
  // интенсивное использование, и сервер требует Referer, см. meta referrer в index.html). Для продакшена
  // замените на свой tile-сервер (PMTiles/OSM) или лицензированный сервис, см. docs/frontend-guide.md.
  const tiles = import.meta.env.VITE_MAP_TILES_URL || DEFAULT_TILES
  return {
    version: 8,
    sources: tiles
      ? { base: { type: 'raster', tiles: [tiles], tileSize: 256, attribution: '© OpenStreetMap contributors' } }
      : {},
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#e9eef6' } },
      ...(tiles ? [{ id: 'base', type: 'raster' as const, source: 'base', paint: { 'raster-saturation': -0.5, 'raster-opacity': 0.85 } }] : []),
    ],
  }
}

/** Маркер строится через DOM API и textContent (без innerHTML), чтобы данные не могли внедрить разметку. */
function createMarkerElement(v: Vehicle, selected: boolean, onSelect?: (id: number) => void): HTMLElement {
  const level = riskOf(v)
  const el = document.createElement('button')
  el.type = 'button'
  el.className = `map-marker${selected ? ' map-marker--selected' : ''}`
  el.style.setProperty('--marker-color', RISK_COLOR[level])
  el.setAttribute('aria-label', `ТС ${v.trId}`)
  const arrow = document.createElement('span')
  arrow.className = 'map-marker__arrow'
  arrow.style.transform = `rotate(${v.heading ?? 0}deg)`
  const label = document.createElement('span')
  label.className = 'map-marker__label'
  label.textContent = formatDeltaLabel(v)
  el.append(arrow, label)
  if (onSelect) el.addEventListener('click', () => onSelect(v.trId))
  return el
}

export default function MapView({ vehicles, selectedTrId, onSelect, dimmed }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markers = useRef<maplibregl.Marker[]>([])
  // true после события 'load': до него нельзя добавлять источники и слои
  const [ready, setReady] = useState(false)

  // создаём карту один раз
  useEffect(() => {
    if (!container.current) return
    const map = new maplibregl.Map({ container: container.current, style: buildStyle(), center: [37.6, 55.75], zoom: 9, attributionControl: { compact: true } })
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    mapRef.current = map
    map.once('load', () => setReady(true))
    return () => {
      map.remove()
      mapRef.current = null
      setReady(false)
    }
  }, [])

  // обновляем маршруты и маркеры при смене данных
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
      const routeFeatures = vehicles
        .filter((v) => v.route.length > 1)
        .map((v) => ({
          type: 'Feature' as const,
          properties: { selected: v.trId === selectedTrId },
          geometry: { type: 'LineString' as const, coordinates: v.route.map((p) => [p.lon, p.lat]) },
        }))
      const sel = vehicles.find((v) => v.trId === selectedTrId)
      const idx = sel ? sel.route.findIndex((p) => p.address === sel.target.address) : -1
      const problem =
        sel && idx > 0
          ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: sel.route.slice(Math.max(0, idx - 2), idx + 1).map((p) => [p.lon, p.lat]) } }]
          : []
      const put = (id: string, features: unknown[], paint: object, layout: object = { 'line-cap': 'round', 'line-join': 'round' }) => {
        const data = { type: 'FeatureCollection', features } as never
        const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined
        if (src) src.setData(data)
        else {
          map.addSource(id, { type: 'geojson', data })
          map.addLayer({ id, type: 'line', source: id, paint: paint as never, layout: layout as never })
        }
      }
      put('routes', routeFeatures, { 'line-color': ['case', ['get', 'selected'], '#485a78', '#a9b5c9'], 'line-width': ['case', ['get', 'selected'], 4, 2] })
      put('problem', problem, { 'line-color': '#c8102e', 'line-width': 6 })

      markers.current.forEach((m) => m.remove())
      markers.current = vehicles
        .filter((v) => v.locationValid && v.lat !== null && v.lon !== null)
        .map((v) => new maplibregl.Marker({ element: createMarkerElement(v, v.trId === selectedTrId, onSelect) }).setLngLat([v.lon as number, v.lat as number]).addTo(map))

      const focus = sel?.locationValid ? sel : undefined
      if (focus && focus.lat !== null && focus.lon !== null) map.easeTo({ center: [focus.lon, focus.lat], zoom: 14 })
      else {
        const b = new maplibregl.LngLatBounds()
        vehicles.forEach((v) => v.lat !== null && v.lon !== null && b.extend([v.lon, v.lat]))
        if (!b.isEmpty()) map.fitBounds(b, { padding: 60, maxZoom: 12, duration: 0 })
      }
  }, [vehicles, selectedTrId, onSelect, ready])

  return <div ref={container} className={`map${dimmed ? ' map--dimmed' : ''}`} role="application" aria-label="Карта маршрутной сети" />
}
