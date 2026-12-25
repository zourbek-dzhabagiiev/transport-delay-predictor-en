/**
 * Security tests: they check sources and configuration, not behavior.
 * Run: npm run test -- src/security. A failure means something unsafe got into the code.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (p.includes('data/mock')) return []
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}
const sources = walk('src').filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes('src/security/'))
const html = readFileSync('index.html', 'utf-8')

describe('source code', () => {
  it.each([
    ['dangerouslySetInnerHTML', /dangerouslySetInnerHTML/],
    ['innerHTML/outerHTML/insertAdjacentHTML', /\.(innerHTML|outerHTML)\b|insertAdjacentHTML/],
    ['eval / new Function', /\beval\s*\(|new Function\s*\(/],
    ['document.write', /document\.write\s*\(/],
    ['script URLs (javascript scheme)', new RegExp('java' + 'script:')],
  ])('has no %s', (_name, re) => {
    const bad = sources.filter((f) => re.test(readFileSync(f, 'utf-8')))
    expect(bad).toEqual([])
  })

  it('has no secret-like strings (keys, tokens, passwords)', () => {
    const re = /(api[_-]?key|secret|token|password|passwd)\s*[:=]\s*['"][^'"\s]{8,}['"]/i
    expect(sources.filter((f) => re.test(readFileSync(f, 'utf-8')))).toEqual([])
  })

  it('loads nothing over http:// (only https or relative paths)', () => {
    const bad = sources.filter((f) => /['"]http:\/\/(?!localhost|127\.0\.0\.1)/.test(readFileSync(f, 'utf-8')))
    expect(bad).toEqual([])
  })
})

describe('index.html', () => {
  it('sets a CSP without unsafe-eval or external scripts', () => {
    expect(html).toMatch(/Content-Security-Policy/)
    expect(html).not.toMatch(/unsafe-eval/)
    expect(html).toMatch(/script-src 'self'/)
    expect(html).toMatch(/object-src 'none'/)
  })
  it('includes no external scripts or styles by URL', () => {
    expect(html).not.toMatch(/<script[^>]+src="https?:/)
    expect(html).not.toMatch(/<link[^>]+href="https?:/)
  })
})

describe('httpApi', () => {
  it('rejects dangerous schemes in VITE_API_BASE_URL', async () => {
    vi.stubEnv('VITE_API_BASE_URL', ['java', 'script:alert(1)'].join(''))
    vi.resetModules()
    await expect(import('../data/httpApi')).rejects.toThrow()
    vi.unstubAllEnvs()
  })
})
