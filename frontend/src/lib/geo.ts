/** MapLibre бросает исключение на широте вне ±90, поэтому такие точки до карты не доходят. */
export function isPosition(lat: number | null, lon: number | null): boolean {
  return lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
}
