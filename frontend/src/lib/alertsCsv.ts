type Row = { t: string; trId: number; forecastS: number; pattern: string; targetAddress: string }

export function alertsCsv(rows: Row[]): string {
  // Text starting with = + - @ are prefixed to block CSV injection in spreadsheets.
  const safe = (v: string | number) => {
    const t = String(v).replace(/"/g, '""')
    return `"${typeof v === 'string' && /^[=+\-@]/.test(t) ? "'" + t : t}"`
  }
  const lines = ['Time,Vehicle,"Forecast, s",Pattern,Stop', ...rows.map((r) => [r.t, r.trId, Math.round(r.forecastS), r.pattern, r.targetAddress].map(safe).join(','))]
  return '\uFEFF' + lines.join('\n')
}
