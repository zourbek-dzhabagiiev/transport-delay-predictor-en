import { describe, expect, it } from 'vitest'
import { isPosition } from './geo'

describe('isPosition', () => {
  it('accepts coordinates within ±90 and ±180', () => {
    expect(isPosition(55.75, 37.6)).toBe(true)
    expect(isPosition(-90, 180)).toBe(true)
  })
  it('rejects impossible and missing coordinates', () => {
    for (const [lat, lon] of [[429.5, 37], [55, 429.5], [-90.1, 0], [0, -180.1], [NaN, 37], [null, 37], [55, null]]) {
      expect(isPosition(lat, lon)).toBe(false)
    }
  })
})
