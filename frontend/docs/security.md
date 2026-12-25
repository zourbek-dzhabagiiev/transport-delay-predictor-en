# Frontend security

## What is done
| Risk | Measure |
|---|---|
| XSS | React escapes output; `dangerouslySetInnerHTML`, `innerHTML`, `eval` and `new Function` are banned by ESLint and tests (`src/security`). Map markers are built through the DOM API and `textContent` |
| Script injection | CSP in `index.html`: scripts and styles from our own origin only, no `unsafe-eval`, `object-src 'none'`, `base-uri 'self'` |
| Fonts and third-party resources | Fonts are local (`@fontsource`), no CDN: no IP leak and no dependency on other servers |
| Unsafe API address | `httpApi.ts` accepts only `http(s)` or a relative path; covered by a test |
| Secrets | There are no secrets in the code, `.env` is in `.gitignore`. Anything prefixed `VITE_` is public: do not put secrets there |
| Vulnerable dependencies | `npm audit` (high threshold), versions pinned in `package-lock.json` |
| User input | Vehicle search accepts only digits, the length is limited, and the value never reaches HTML |
| Referrer leak | `strict-origin-when-cross-origin`: only the origin goes out, not the full address (the OSM tile server needs it) |
| Excess privileges | No data in `localStorage`, no cookies, `credentials: 'same-origin'` |

## How to check
```bash
npm run security        # ESLint + npm audit + security tests
npm run security:full   # also gitleaks (secrets) and semgrep (OWASP, React, TypeScript)
```
`security:full` skips gitleaks and semgrep if they are not installed.

## What the server side has to provide (the frontend cannot do it)
- Response headers: `Content-Security-Policy` (including `frame-ancestors 'none'`, which does not work in `<meta>`), `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`, `Strict-Transport-Security` (HTTPS).
- Dispatcher authentication and authorization, CORS for your own domain only, rate limiting.
- Validation of all data on the backend: the frontend treats server responses as untrusted, but the schema is worth checking there too.
- Dispatcher actions (sending a spare vehicle) must require a confirmed user and be written to a log.

## Open items
- API responses are not validated against a schema (for example zod) on the client. Worth adding when connecting a backend.
- If you use map tiles from another domain, add it to the CSP (`connect-src`, `img-src`).
