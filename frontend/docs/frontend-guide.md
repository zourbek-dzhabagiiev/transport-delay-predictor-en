# Руководство для фронтендера

## Быстрый старт

Запустите исторический API из корня проекта: `python3 -B -m backend.api`. Из `frontend/`:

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
- **Данные:** `AppShell` загружает общий снимок и статус через `useHistoryReplay`. Реализацию выбирает `src/data/index.ts` по `VITE_API_MODE`; по умолчанию используется HTTP.
  Мок собирается скриптом `npm run mock` из `dataset/validate` (прогноз в нём имитация).
- **Риск:** `classifyRisk()` в `lib/risk.ts` (пороги из README датасета: −60 / +120 / +300 с). Риск всегда показывается
  формой значка и словом, а не только цветом.
- **Состояния:** в mock-режиме добавьте к адресу `?state=offline`, `?state=modelDown` или `?state=degraded`, чтобы посмотреть демо деградации.
- **Карта:** `features/map/MapView.tsx`. Подложка включается переменной `VITE_MAP_TILES_URL`. Для российской интеграции
  (Яндекс Карты, 2ГИС) достаточно переписать этот один компонент, его props менять не нужно.
- **Токены:** менять цвета и шрифты только в `styles/tokens.css`.

## Адаптивность
Целевой размер 1440 px. До 1279 px меню сворачивается, KPI идут 2×2, карта и список складываются в колонку.
Меньше 1024 px показывается заглушка «нужен экран шире»: мобильной версии нет намеренно (рабочее место диспетчера).

## Что осталось сделать
- Подложка карты: сейчас демо-тайлы OpenStreetMap (только для разработки). Подробный план замены на PMTiles: `docs/basemap-plan.md`. Для продакшена: PMTiles/свой tile-сервер под палитру «Эмаль»
  или Яндекс Карты / 2ГИС (заменить только `features/map/MapView.tsx`). Адрес тайлов: `VITE_MAP_TILES_URL`, домен добавить в CSP.
- Добавить проверку схемы ответов.
- В mock-режиме вероятность, причина, паттерны, рекомендация и прогноз считаются простыми правилами в `scripts/build_mock_data.py` (имитация).
  В HTTP-режиме эти поля приходят от backend.
- Уведомление «Новый алерт» появляется, если `/alerts` вернул событие текущего среза. Уведомление и ссылка в журнале открывают карточку на момент срабатывания.
- Мок: «сейчас» = 12:30, у части ТС прогнозные точки есть только в другое время дня, поэтому у них короткая история на графике.
- Экраны «Транспорт» и «Сценарии» проще, чем в Figma; what-if считает иллюстративно.
