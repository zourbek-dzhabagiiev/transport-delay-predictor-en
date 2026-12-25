import { alertsCsv } from './alertsCsv'

const row = { t: '2026-03-06 07:45:00', trId: 7001, forecastS: 297, pattern: 'Growing delay', targetAddress: 'Observatory' }

describe('alertsCsv', () => {
  it('starts with a BOM and separates columns with commas', () => {
    expect(alertsCsv([row])).toBe('\uFEFFTime,Vehicle,"Forecast, s",Pattern,Stop\n"2026-03-06 07:45:00","7001","297","Growing delay","Observatory"')
  })
  it('keeps a stop with a comma and a quote in one cell', () => {
    expect(alertsCsv([{ ...row, targetAddress: 'Depot, the "Old" one' }])).toContain(',"Depot, the ""Old"" one"')
  })
  it('escapes values that a spreadsheet would read as a formula', () => {
    expect(alertsCsv([{ ...row, targetAddress: '=1+1' }])).toContain(`,"'=1+1"`)
  })
  it('exports a negative forecast as a plain number', () => {
    expect(alertsCsv([{ ...row, forecastS: -20 }])).toContain(',"-20",')
  })
  it('rounds the forecast to whole seconds', () => {
    expect(alertsCsv([{ ...row, forecastS: 297.47661200000096 }])).toContain(',"297",')
  })
  it('still escapes a text value that starts with a minus', () => {
    expect(alertsCsv([{ ...row, targetAddress: '-1+1' }])).toContain(`,"'-1+1"`)
  })
})
