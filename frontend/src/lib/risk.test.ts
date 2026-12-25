import { classifyRisk } from './risk'
import { formatDelay, formatDelayShort } from './format'

describe('classifyRisk', () => {
  it('splits delays by the README thresholds', () => {
    expect(classifyRisk(-61, true)).toBe('early')
    expect(classifyRisk(0, true)).toBe('low')
    expect(classifyRisk(121, true)).toBe('medium')
    expect(classifyRisk(301, true)).toBe('high')
  })
  it('does not rate risk without coordinates', () => {
    expect(classifyRisk(500, false)).toBe('nodata')
  })
  it('tells a missing forecast from an on-time arrival', () => {
    expect(classifyRisk(null, true)).toBe('nodata')
    expect(classifyRisk(0, true)).toBe('low')
  })
})

describe('formatDelay', () => {
  it('adds the sign and splits into minutes and seconds', () => {
    expect(formatDelay(372)).toBe('+6 min 12 s')
    expect(formatDelay(-80)).toBe('−1 min 20 s')
    expect(formatDelay(0)).toBe('0 s')
    expect(formatDelay(120)).toBe('+2 min')
  })
})

describe('rounding near zero', () => {
  it('drops the sign when the shown value is zero', () => {
    expect(formatDelay(-0.16)).toBe('0 s')
    expect(formatDelay(0.4)).toBe('0 s')
    expect(formatDelayShort(-29)).toBe('0 min')
    expect(formatDelayShort(29)).toBe('0 min')
    expect(formatDelayShort(-30)).toBe('−1 min')
  })
})
