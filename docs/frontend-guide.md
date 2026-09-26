# Руководство для фронтендера

## Быстрый старт
```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run test       # юнит-тесты и тесты безопасности
npm run lint
npm run build
```

## Структура
```
src/
  styles/        tokens.css (цвета, шрифты, отступы из Figma), base.css, components.css, screens.css
  types/         domain.ts: типы данных (контракт с backend, см. docs/api-contract.md)
  lib/           risk.ts (пороги и классы риска), format.ts (задержки, время), useAsync.ts
  data/          api.ts (интерфейс), mockApi.ts (данные из датасета), httpApi.ts (backend), mock/*.json
  components/    RiskBadge, RiskIcon, Button, KpiCard, VehicleRow, ConnectionStatus, Toast, Modal, DeviationChart, States
  features/map/  MapView (MapLibre), MapLegend, labels
  layout/        AppShell: меню, шапка, баннеры состояний
  screens/       Dashboard (01), Incident (02), Alerts (03), Transport (05), Scenarios (06)
```
Названия компонентов совпадают с компонентами в Figma (страница Components): проще искать соответствие.

## Как это устроено
- **Данные:** экран вызывает `api.getSnapshot()` и т.п. Реализацию выбирает `src/data/index.ts` по `VITE_API_MODE`.
  Мок собирается скриптом `npm run mock` из `dataset/validate` (прогноз в нём имитация).
- **Риск:** `classifyRisk()` в `lib/risk.ts` (пороги из README датасета: −60 / +120 / +300 с). Риск всегда показывается
  формой значка и словом, а не только цветом.
- **Состояния:** добавьте к адресу `?state=offline`, `?state=modelDown` или `?state=degraded`, чтобы посмотреть экраны деградации.
- **Карта:** `features/map/MapView.tsx`. Подложка включается переменной `VITE_MAP_TILES_URL`. Для российской интеграции
  (Яндекс Карты, 2ГИС) достаточно переписать этот один компонент, его props менять не нужно.
- **Токены:** менять цвета и шрифты только в `styles/tokens.css`.

## Адаптивность
Целевой размер 1440 px. До 1279 px меню сворачивается, KPI идут 2×2, карта и список складываются в колонку.
Меньше 1024 px показывается заглушка «нужен экран шире»: мобильной версии нет намеренно (рабочее место диспетчера).

## Что осталось сделать
- Подложка карты: сейчас демо-тайлы OpenStreetMap (только для разработки). Подробный план замены на PMTiles: `docs/basemap-plan.md`. Для продакшена: PMTiles/свой tile-сервер под палитру «Эмаль»
  или Яндекс Карты / 2ГИС (заменить только `features/map/MapView.tsx`). Адрес тайлов: `VITE_MAP_TILES_URL`, домен добавить в CSP.
- Подключить реальный backend (`VITE_API_MODE=http`), добавить проверку схемы ответов (zod).
- Вероятность, причина, паттерны, рекомендация и прогноз сейчас считаются простыми правилами в `scripts/build_mock_data.py` (имитация).
  Когда будет ML-модуль, эти поля придут от него.
- Тост «новый алерт» на дашборде показывается по таймеру для демо; в бою его должен вызывать поток событий (WebSocket/SSE).
- Мок: «сейчас» = 12:30, у части ТС прогнозные точки есть только в другое время дня, поэтому у них короткая история на графике.
- Экраны «Транспорт» и «Сценарии» проще, чем в Figma; what-if считает иллюстративно.
