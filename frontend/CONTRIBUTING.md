# How to work as a team

## Branches and commits
- `main` always works. New work goes in a `feature/<short-name>` or `fix/<short-name>` branch, then a Pull Request into `main`.
- One PR = one task. Fill in the PR template. CI (GitHub Actions) must be green.
- Keep commits short and to the point: "Add a route filter to alerts".

## Before you commit
```bash
npm run typecheck && npm run lint && npm test
npm run security      # if you touched data, dependencies or the map
```

## Code rules
- Screens get data only through `src/data` (the `DispatcherApi` interface). Do not call `fetch` in components.
- Describe new data fields first in `src/types/domain.ts` and `docs/api-contract.md`, then in the mock script `scripts/build_mock_data.py`.
- Styles: classes in `src/styles/*.css`, values only from `tokens.css`. Component names match Figma.
- Write comments in English, and only where the logic is not obvious ("why", not "what").
- Security: no `innerHTML`/`dangerouslySetInnerHTML`/`eval`, no secrets in code, `VITE_*` variables are public. See `docs/security.md`.
- Accessibility: interactive elements are `<button>` or `<a>`, icon buttons have an `aria-label`, risk is not shown by color alone.

## Who owns what
Frontend: this directory. Backend and the ML module: separate parts of the team, with the shared contract in `docs/api-contract.md`.
If you change the contract, tell the others.
