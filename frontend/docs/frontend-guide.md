# Frontend developer guide

## Quick start

Start the history API from the project root: `python3 -B -m backend.api`. From `frontend/`:

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run test       # unit and security tests
npm run lint
npm run build
```

## Structure
```
src/
  styles/        tokens.css (colors, fonts, spacing from Figma), base.css, components.css, screens.css
  types/         domain.ts: data types (the contract with backend, see docs/api-contract.md)
  lib/           risk.ts (risk thresholds and classes), format.ts (delays, time), useAsync.ts
  data/          api.ts (interface), mockApi.ts (synthetic data), httpApi.ts (backend), mock/*.json
  components/    RiskBadge, RiskIcon, Button, KpiCard, VehicleRow, ConnectionStatus, Toast, Modal, DeviationChart, States
  features/map/  MapView (MapLibre), MapLegend, labels
  layout/        AppShell: menu, header, state banners
  screens/       Dashboard (01), Incident (02), Alerts (03), Transport (05), Scenarios (06)
```
Component names match the components in Figma (the Components page), so they are easy to match up.

## How it works
- **Data:** `AppShell` loads a shared snapshot and status through `useHistoryReplay`. `src/data/index.ts` picks the implementation by `VITE_API_MODE`; HTTP is the default.
  The mock is built by `npm run mock` from `demo-data/validate` (synthetic data, with an imitated forecast).
- **Risk:** `classifyRisk()` in `lib/risk.ts` (thresholds: −60 / +120 / +300 s). Risk is always shown
  by the icon shape and a word, not color alone.
- **States:** in mock mode add `?state=offline`, `?state=modelDown` or `?state=degraded` to the address to see the degradation demo.
- **Map:** `features/map/MapView.tsx`. The basemap is set by the `VITE_MAP_TILES_URL` variable. Switching to a hosted map
  service only needs this one component rewritten; its props do not have to change.
- **Tokens:** change colors and fonts only in `styles/tokens.css`.

## Responsiveness
The target width is 1440 px. Up to 1279 px the menu collapses, KPIs go 2×2, and the map and list stack into one column.
Below 1024 px a "wider screen needed" notice is shown: there is no mobile version on purpose (this is a dispatcher's workstation).

## What is left to do
- Basemap: for now the OpenStreetMap demo tiles (development only). The detailed plan for moving to PMTiles is in `docs/basemap-plan.md`. For production: PMTiles or your own tile server in the "Enamel" palette,
  or a hosted map service (replace only `features/map/MapView.tsx`). The tile address is `VITE_MAP_TILES_URL`; add the domain to the CSP.
- Add response schema validation.
- In mock mode, probability, cause, patterns, recommendation and forecast are computed by simple rules in `scripts/build_mock_data.py` (an imitation).
  In HTTP mode these fields come from the backend.
- The "New alert" notification appears when `/alerts` returns an event for the current snapshot. The notification and the link in the log open the card at the trigger moment.
- Mock: "now" is 07:45, shortly after the forecast points begin at 07:30, so the deviation charts have a short history.
- The "Vehicles" screen is simpler than in Figma. "Scenarios" differs from Figma: instead of choosing a measure there are three model inputs and a forecast recalculation; the figures for measures in the mockup are illustrative.
