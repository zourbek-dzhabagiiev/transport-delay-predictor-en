/**
 * Тесты безопасности: проверяют исходники и конфигурацию, а не поведение.
 * Запуск: npm run test -- src/security. Падение теста = в код попало небезопасное решение.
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

describe('исходный код', () => {
  it.each([
    ['dangerouslySetInnerHTML', /dangerouslySetInnerHTML/],
    ['innerHTML/outerHTML/insertAdjacentHTML', /\.(innerHTML|outerHTML)\b|insertAdjacentHTML/],
    ['eval / new Function', /\beval\s*\(|new Function\s*\(/],
    ['document.write', /document\.write\s*\(/],
    ['script-URL (схема javascript)', new RegExp('java' + 'script:')],
  ])('не содержит %s', (_name, re) => {
    const bad = sources.filter((f) => re.test(readFileSync(f, 'utf-8')))
    expect(bad).toEqual([])
  })

  it('не содержит похожих на секреты строк (ключи, токены, пароли)', () => {
    const re = /(api[_-]?key|secret|token|password|passwd)\s*[:=]\s*['"][^'"\s]{8,}['"]/i
    expect(sources.filter((f) => re.test(readFileSync(f, 'utf-8')))).toEqual([])
  })

  it('не грузит ресурсы по http:// (только https или относительные пути)', () => {
    const bad = sources.filter((f) => /['"]http:\/\/(?!localhost|127\.0\.0\.1)/.test(readFileSync(f, 'utf-8')))
    expect(bad).toEqual([])
  })
})

describe('index.html', () => {
  it('задаёт CSP без unsafe-eval и без внешних скриптов', () => {
    expect(html).toMatch(/Content-Security-Policy/)
    expect(html).not.toMatch(/unsafe-eval/)
    expect(html).toMatch(/script-src 'self'/)
    expect(html).toMatch(/object-src 'none'/)
  })
  it('не подключает внешние скрипты и стили по URL', () => {
    expect(html).not.toMatch(/<script[^>]+src="https?:/)
    expect(html).not.toMatch(/<link[^>]+href="https?:/)
  })
})

describe('httpApi', () => {
  it('отвергает опасные схемы в VITE_API_BASE_URL', async () => {
    vi.stubEnv('VITE_API_BASE_URL', ['java', 'script:alert(1)'].join(''))
    vi.resetModules()
    await expect(import('../data/httpApi')).rejects.toThrow()
    vi.unstubAllEnvs()
  })
})
