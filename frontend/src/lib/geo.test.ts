import { describe, expect, it } from 'vitest'
import { isPosition } from './geo'

describe('isPosition', () => {
  it('принимает координаты в пределах ±90 и ±180', () => {
    expect(isPosition(55.75, 37.6)).toBe(true)
    expect(isPosition(-90, 180)).toBe(true)
  })
  it('отклоняет невозможные и отсутствующие координаты', () => {
    for (const [lat, lon] of [[429.5, 37], [55, 429.5], [-90.1, 0], [0, -180.1], [NaN, 37], [null, 37], [55, null]]) {
      expect(isPosition(lat, lon)).toBe(false)
    }
  })
})
