import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// The MapLibre worker is a separate file from our origin (not blob:), which the strict CSP allows.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

maplibregl.setWorkerUrl(workerUrl)
import type { RiskLevel, Vehicle } from '../../types/domain'
import { classifyRisk, RISK_ORDER, riskOf } from '../../lib/risk'
import { isPosition } from '../../lib/geo'
import { formatDeltaLabel } from './labels'

/**
 * MapLibre GL map. The basemap comes from ONE variable, VITE_MAP_TILES_URL
 * (raster tiles like https://.../{z}/{x}/{y}.png). To switch to another map library,
 * rewrite this component; its props can stay the same.
 * Add the tile domain to connect-src and img-src in index.html (CSP).
 *
 * TODO (see docs/basemap-plan.md): replace the OSM demo basemap with our own vector basemap of Toronto
 * in PMTiles format, styled with the "Enamel" palette. External tile servers would no longer be needed.
 */
interface Props {
  vehicles: Vehicle[]
  selectedTrId?: number | null
  onSelect?: (trId: number) => void
  /** dimmed map behind the incident card */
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
  // The default OpenStreetMap basemap is for development and demos only: OSM policy forbids heavy use
  // and its server requires a Referer (see meta referrer in index.html). In production use your own
  // tile server (PMTiles/OSM) or a licensed service, see docs/frontend-guide.md.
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

/** Built with the DOM API and textContent (no innerHTML), so data cannot inject markup. */
function createVehicleMarker(id: number, onSelect: () => ((id: number) => void) | undefined, interactive: boolean) {
  const el = interactive ? document.createElement('button') : document.createElement('div')
  if (el instanceof HTMLButtonElement) {
    el.type = 'button'
    el.addEventListener('click', () => onSelect()?.(id))
  }
  const arrow = document.createElement('span')
  arrow.className = 'map-marker__arrow'
  const label = document.createElement('span')
  label.className = 'map-marker__label'
  el.append(arrow, label)
  const marker = new maplibregl.Marker({ element: el, anchor: 'left', offset: [-16, 0] })
  return {
    marker,
    update(v: Vehicle, selected: boolean) {
      el.classList.add('map-marker')
      el.classList.toggle('map-marker--selected', selected)
      el.style.setProperty('--marker-color', RISK_COLOR[riskOf(v)])
      el.style.zIndex = String(selected ? 6 : 5 - RISK_ORDER[riskOf(v)])
      el.setAttribute('aria-label', `Vehicle ${v.trId}`)
      arrow.style.transform = `rotate(${v.heading ?? 0}deg)`
      label.textContent = formatDeltaLabel(v)
    },
  }
}

export default function MapView({ vehicles, selectedTrId, onSelect, dimmed }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markers = useRef(new Map<number, ReturnType<typeof createVehicleMarker>>())
  const lastFocus = useRef<number | null | undefined>(undefined)
  const select = useRef(onSelect)
  useEffect(() => { select.current = onSelect }, [onSelect])
  // true after 'load': sources and layers cannot be added before it
  const [ready, setReady] = useState(false)

  // create the map once
  useEffect(() => {
    if (!container.current) return
    const map = new maplibregl.Map({ container: container.current, style: buildStyle(), center: [-79.4, 43.705], zoom: 9, attributionControl: { compact: true } })
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    mapRef.current = map
    map.once('load', () => setReady(true))
    const activeMarkers = markers.current
    return () => {
      activeMarkers.forEach(({ marker }) => marker.remove())
      activeMarkers.clear()
      lastFocus.current = undefined
      map.remove()
      mapRef.current = null
      setReady(false)
    }
  }, [])

  // update routes and markers when the data changes
  useEffect(() => {
    const map = mapRef.current
    if (!map || !ready) return
    const drawable = <T extends { lat: number; lon: number }>(points: T[]) => points.filter((p) => isPosition(p.lat, p.lon))
      // A leg between adjacent stops is colored by the delay at its end.
      const routeFeatures = vehicles.flatMap((v) => {
        const selected = v.trId === selectedTrId
        const points = drawable(v.route)
        return points.slice(1).map((end, i) => ({
          type: 'Feature' as const,
          properties: {
            selected,
            // Behind the incident card other routes stay gray so they do not compete with the selected one.
            risk: end.delayS === undefined || (selectedTrId != null && !selected) ? 'none' : classifyRisk(end.delayS, true),
            forecast: Boolean(end.forecast),
          },
          geometry: { type: 'LineString' as const, coordinates: [[points[i].lon, points[i].lat], [end.lon, end.lat]] },
        }))
      })
      // Colored legs are drawn over gray ones, the selected vehicle over the rest.
      const order = (f: (typeof routeFeatures)[number]) => Number(f.properties.selected) * 2 + Number(f.properties.risk !== 'none')
      routeFeatures.sort((a, b) => order(a) - order(b))
      const sel = vehicles.find((v) => v.trId === selectedTrId)
      const idx = sel?.target ? sel.route.findIndex((p) => p.address === sel.target?.address) : -1
      // Demo data has no segment geometry, so take the route piece before the target.
      const fallback = sel && sel.problemPath === undefined && idx > 0 ? sel.route.slice(Math.max(0, idx - 2), idx + 1) : []
      const path = drawable(sel?.problemPath ?? fallback)
      const problem =
        path.length > 1
          ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: path.map((p) => [p.lon, p.lat]) } }]
          : []
      const put = (id: string, features: unknown[], paint: object, layout: object = { 'line-cap': 'round', 'line-join': 'round' }, filter?: unknown) => {
        const data = { type: 'FeatureCollection', features } as never
        const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined
        if (src) src.setData(data)
        else {
          map.addSource(id, { type: 'geojson', data })
          map.addLayer({ id, type: 'line', source: id, paint: paint as never, layout: layout as never, ...(filter ? { filter: filter as never } : {}) })
        }
      }
      const color = [
        'match', ['get', 'risk'],
        'high', RISK_COLOR.high, 'medium', RISK_COLOR.medium, 'low', RISK_COLOR.low, 'early', RISK_COLOR.early,
        ['case', ['get', 'selected'], '#485a78', '#a9b5c9'],
      ]
      const width = ['case', ['get', 'selected'], 4, 2]
      // A white casing keeps colored lines readable on any basemap.
      const colored = routeFeatures.filter((f) => f.properties.risk !== 'none')
      put('routes-casing', colored, { 'line-color': '#ffffff', 'line-width': ['case', ['get', 'selected'], 7, 4] })
      put('routes', routeFeatures, { 'line-color': color, 'line-width': width }, undefined, ['!', ['get', 'forecast']])
      // The forecast is dashed, as on the deviation chart.
      put('routes-forecast', routeFeatures, { 'line-color': color, 'line-width': width, 'line-dasharray': [2, 1.5] }, { 'line-join': 'round' }, ['get', 'forecast'])
      put('problem', problem, { 'line-color': '#c8102e', 'line-width': 6 })

      const bounds = new maplibregl.LngLatBounds()
      const visibleIds = new Set<number>()
      for (const v of vehicles) {
        if (!v.locationValid || !isPosition(v.lat, v.lon)) continue
        const position: [number, number] = [v.lon!, v.lat!]
        bounds.extend(position)
        visibleIds.add(v.trId)
        let item = markers.current.get(v.trId)
        if (!item) {
          item = createVehicleMarker(v.trId, () => select.current, Boolean(select.current))
          item.marker.setLngLat(position).addTo(map)
          markers.current.set(v.trId, item)
        } else item.marker.setLngLat(position)
        item.update(v, v.trId === selectedTrId)
      }
      for (const [id, { marker }] of markers.current) {
        if (!visibleIds.has(id)) {
          marker.remove()
          markers.current.delete(id)
        }
      }
      // The history clock moves vehicles but keeps the map zoom and position.
      const focusId = selectedTrId ?? null
      if (lastFocus.current !== focusId) {
        const selPosition: [number, number] | null =
          sel?.locationValid && isPosition(sel.lat, sel.lon) ? [sel.lon!, sel.lat!] : null
        const problemArea = drawable(sel?.problemPath ?? [])
        if (problemArea.length > 1) {
          const area = new maplibregl.LngLatBounds()
          for (const p of problemArea) area.extend([p.lon, p.lat])
          if (selPosition) area.extend(selPosition)
          map.fitBounds(area, { padding: 80, maxZoom: 15, duration: 0 })
          lastFocus.current = focusId
        } else if (selPosition) {
          map.jumpTo({ center: selPosition, zoom: 12 })
          lastFocus.current = focusId
        } else if (!bounds.isEmpty()) {
          // the legend sits on the right of the overview map, so wide maps keep that side free
          const withLegend = !dimmed && (container.current?.clientWidth ?? 0) > 600
          const padding = withLegend ? { top: 40, bottom: 40, left: 60, right: 270 } : 60
          map.fitBounds(bounds, { padding, maxZoom: 12, duration: 0 })
          if (focusId === null) lastFocus.current = focusId
        }
      }
  }, [vehicles, selectedTrId, ready, dimmed])

  return <div ref={container} className={`map${dimmed ? ' map--dimmed' : ''}`} role="application" aria-label="Route network map" />
}
