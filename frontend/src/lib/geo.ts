/** MapLibre throws on latitudes outside ±90, so such points never reach the map. */
export function isPosition(lat: number | null, lon: number | null): boolean {
  return lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
}
