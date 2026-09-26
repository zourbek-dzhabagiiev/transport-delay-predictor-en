import { classifyRisk } from './risk'
import { formatDelay } from './format'

describe('classifyRisk', () => {
  it('делит задержку по порогам из README', () => {
    expect(classifyRisk(-61, true)).toBe('early')
    expect(classifyRisk(0, true)).toBe('low')
    expect(classifyRisk(121, true)).toBe('medium')
    expect(classifyRisk(301, true)).toBe('high')
  })
  it('без координат риск не считается', () => {
    expect(classifyRisk(500, false)).toBe('nodata')
  })
})

describe('formatDelay', () => {
  it('ставит знак и разбивает на минуты и секунды', () => {
    expect(formatDelay(372)).toBe('+6 мин 12 с')
    expect(formatDelay(-80)).toBe('−1 мин 20 с')
    expect(formatDelay(0)).toBe('0 с')
    expect(formatDelay(120)).toBe('+2 мин')
  })
})
