# Dispatcher dashboard: early forecasting of transit delays

The project frontend: map, incident card, alerts, vehicles, "what if" scenarios.
Stack: **React 19 + TypeScript + Vite**, map on **MapLibre GL**, tests on **Vitest**. By default the map and the card get telemetry and forecasts from the history API.

## Quick start

You need Python 3.10 or newer and [Node.js](https://nodejs.org) of the version in `.nvmrc` or newer. From the project root, start the API in a separate terminal.

```bash
python3 -B -m backend.api
```

In `frontend/`:

```bash
npm ci             # installs dependencies from package-lock.json
npm run dev        # starts the dev server
```

Open **http://127.0.0.1:5173/** in Google Chrome and check the scenario:

1. On "Map" the source is "History", the recording time is `07:30:00`, and "Vehicles with forecast" shows "15 of 16".
2. Open vehicle **7001** from the map or the list. The target stop is "Ice Rink", the horizon 12 min, the probability 9%.
3. Press "Next snapshot". At `07:35:00` the marker moves and the card shows "Library" and an 11 min horizon. "Play" requests the next snapshot every 5 seconds, "Pause" stops the automatic advance.
4. If a vehicle has no forecast point in some snapshot, the open card shows "No forecast" and "No estimate". "Restart" returns to the first snapshot.

For the standalone demo with mock data, run `VITE_API_MODE=mock npm run dev`. The full scenario with alerts and the live stream is described in [DEMO.md](../DEMO.md).

The hosted demo on GitHub Pages is built with `VITE_API_MODE=demo`: instead of a backend the app reads its answers, saved beforehand by `backend/export_demo.py`. The build steps are in [pages.yml](../.github/workflows/pages.yml).

The dev server compiles TypeScript and JSX and serves the page over HTTP.
To view the production build, run `npm run build && npm run preview` and open [the preview](http://127.0.0.1:4173/).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | dev server with hot reload |
| `npm run build` | type check and build into `dist/` |
| `npm run preview` | view the build locally |
| `npm run typecheck` | TypeScript type check |
| `npm run lint` | ESLint (including security rules) |
| `npm test` | all tests (unit and security) |
| `npm run security` | linter + `npm audit` + security tests |
| `npm run security:full` | also secret search (gitleaks) and semgrep, if installed |
| `npm run mock` | rebuild the mock data from the synthetic data (needs Python 3 and the `demo-data` directory: `python3 -m scripts.generate_data` in the root) |

## What to open in the browser

| Address | Screen |
|---|---|
| `/` | Map: KPIs, map with vehicles, list sorted by risk |
| `/incident/7001` | Incident card (click a vehicle on the map or in the list) |
| `/alerts` | Active alerts and history |
| `/transport` | Vehicle table |
| `/scenarios` | "What if" scenarios |
| `/?state=offline` | Mock mode demo: no connection to the live stream |
| `/?state=modelDown` | Mock mode demo: forecast model unavailable |

## Project structure

```
src/
  styles/        tokens.css (colors, fonts, spacing from Figma), base.css, components.css, screens.css
  types/         domain.ts: data types, the shared contract with backend and ML
  lib/           risk.ts (risk thresholds and classes), format.ts (delays, time), useAsync.ts
  data/          api.ts (interface), mockApi.ts (synthetic data), httpApi.ts (backend), mock/*.json
  components/    RiskBadge, RiskIcon, Button, KpiCard, VehicleRow, ConnectionStatus, Toast, Modal, DeviationChart
  features/map/  MapView (MapLibre), MapLegend
  layout/        AppShell: menu, header, state banners
  screens/       Dashboard, Incident, Alerts, Transport, Scenarios
  security/      security tests (check the sources and the CSP)
scripts/         build_mock_data.py (mock from synthetic data), security-scan.sh
docs/            frontend-guide.md, api-contract.md, security.md
```

## How it works (the essentials in a minute)

1. **Data.** `AppShell` loads one snapshot and the status for the same recording time, then passes them to all screens. Vite proxies `/api/v1` to `127.0.0.1:8000`; a deployed build needs a proxy on the same path.
2. **Risk.** Thresholds (−60 / +120 / +300 s) and classes are in `src/lib/risk.ts`. Risk is always shown with an icon (shape) and a word, not color alone.
3. **Map.** One component, `src/features/map/MapView.tsx`. The default basemap is OpenStreetMap (demo only).
   Switching to a hosted map service means rewriting only this file.
4. **Styles.** Values (colors, fonts, spacing) live only in `src/styles/tokens.css`. The fonts (Oswald, Source Sans 3, Overpass Mono)
   are part of the project (`@fontsource` packages) and are not loaded from the internet.
5. **Responsiveness.** The target width is 1440 px. Up to 1279 px the menu collapses and grids stack into one column. Below 1024 px a "wider screen needed" notice is shown.

## Not done yet

The list is in [docs/frontend-guide.md](docs/frontend-guide.md): a production basemap of Toronto (plan: [docs/basemap-plan.md](docs/basemap-plan.md)), response schema validation,
a simplified "Vehicles" screen, estimating the effect of dispatcher actions (on "Scenarios" the model recalculates the forecast only from its own inputs).

## Documentation

- [docs/frontend-guide.md](docs/frontend-guide.md): guide and task list
- [docs/api-contract.md](docs/api-contract.md): what data the interface needs (for backend and ML)
- [docs/basemap-plan.md](docs/basemap-plan.md): plan for a Toronto basemap (PMTiles), not implemented yet
- [docs/security.md](docs/security.md): what is done for security and what the server needs
- [CONTRIBUTING.md](CONTRIBUTING.md): contribution rules
- Design: the project's Figma file ("Enamel" palette)

## Data and licenses

OpenStreetMap tiles © OpenStreetMap contributors, ODbL.
