# Диспетчерский дашборд: раннее прогнозирование задержек транспорта

Фронтенд хакатонного проекта (Москва): карта, карточка инцидента, алерты, транспорт, сценарии «что если».
Стек: **React 19 + TypeScript + Vite**, карта на **MapLibre GL**, тесты на **Vitest**. Карта и карточка по умолчанию получают телеметрию и прогнозы из исторического API.

## Быстрый старт

Нужны Python 3.10 или новее и [Node.js](https://nodejs.org) версии из файла `.nvmrc` или новее. Из корня проекта запустите API в отдельном терминале.

```bash
python3 -B -m backend.api
```

В каталоге `frontend/`:

```bash
npm ci             # устанавливает зависимости по package-lock.json
npm run dev        # запускает сервер разработки
```

Откройте в Google Chrome **http://127.0.0.1:5173/**. Проверьте сценарий:

1. На «Карте» источник — «История», время в записи — `03:35:00`, покрытие — «1 из 15».
4. На `04:00:00` у этого ТС нет прогнозной точки: открытая карточка покажет «Нет прогноза» и «Нет оценки». «В начало» возвращает исходный срез.

Для автономного демо с прежними заглушками запустите `VITE_API_MODE=mock npm run dev`. Полный сценарий с алертами и живым потоком описан в [DEMO.md](../DEMO.md).

Сервер разработки компилирует TypeScript и JSX и отдаёт страницу по HTTP.
Для просмотра готовой сборки выполните `npm run build && npm run preview` и откройте [предпросмотр](http://127.0.0.1:4173/).

## Команды

| Команда | Что делает |
|---|---|
| `npm run dev` | сервер разработки с горячей перезагрузкой |
| `npm run build` | проверка типов и сборка в `dist/` |
| `npm run preview` | локальный просмотр сборки |
| `npm run typecheck` | проверка типов TypeScript |
| `npm run lint` | ESLint (в том числе правила безопасности) |
| `npm test` | все тесты (юнит и безопасность) |
| `npm run security` | линтер + `npm audit` + тесты безопасности |
| `npm run security:full` | плюс поиск секретов (gitleaks) и semgrep, если установлены |
| `npm run mock` | пересобрать мок-данные из датасета (нужен Python 3 и папка `dataset`) |

## Что открыть в браузере

| Адрес | Экран |
|---|---|
| `/` | Карта: KPI, карта с ТС, список по убыванию риска |
| `/incident/7001` | Карточка инцидента (клик по ТС на карте или в списке) |
| `/alerts` | Активные алерты и история |
| `/transport` | Таблица по ТС |
| `/scenarios` | Сценарии «что если» |
| `/?state=offline` | Демо в mock-режиме: нет связи с эмулятором |
| `/?state=modelDown` | Демо в mock-режиме: модель прогноза недоступна |

## Структура проекта

```
src/
  styles/        tokens.css (цвета, шрифты, отступы из Figma), base.css, components.css, screens.css
  types/         domain.ts: типы данных, общий контракт с backend и ML
  lib/           risk.ts (пороги и классы риска), format.ts (задержки, время), useAsync.ts
  data/          api.ts (интерфейс), mockApi.ts (данные из датасета), httpApi.ts (backend), mock/*.json
  components/    RiskBadge, RiskIcon, Button, KpiCard, VehicleRow, ConnectionStatus, Toast, Modal, DeviationChart
  features/map/  MapView (MapLibre), MapLegend
  layout/        AppShell: меню, шапка, баннеры состояний
  screens/       Dashboard, Incident, Alerts, Transport, Scenarios
  security/      тесты безопасности (проверяют исходники и CSP)
scripts/         build_mock_data.py (мок из датасета), security-scan.sh
docs/            frontend-guide.md, api-contract.md, security.md
```

## Как это устроено (главное за минуту)

1. **Данные.** `AppShell` загружает один снимок и статус на то же время записи, затем передаёт их всем экранам. Vite проксирует `/api/v1` на `127.0.0.1:8000`; в развёрнутой сборке нужен прокси по тому же пути.
2. **Риск.** Пороги (−60 / +120 / +300 с) и классы в `src/lib/risk.ts`. Риск всегда показывается значком (форма) и словом, не только цветом.
3. **Карта.** Один компонент `src/features/map/MapView.tsx`. Подложка по умолчанию OpenStreetMap (только для демо).
   Для Яндекс Карт или 2ГИС переписывается только этот файл.
4. **Стили.** Значения (цвета, шрифты, отступы) только в `src/styles/tokens.css`. Шрифты (Oswald, Source Sans 3, Overpass Mono)
   лежат в проекте (пакеты `@fontsource`), из интернета не грузятся.
5. **Адаптивность.** Целевой размер 1440 px. До 1279 px меню сворачивается, сетки идут в колонку. Меньше 1024 px показывается заглушка.

## Что ещё не сделано

Список в [docs/frontend-guide.md](docs/frontend-guide.md): продовая подложка Москвы (план: [docs/basemap-plan.md](docs/basemap-plan.md)), проверка схемы ответов,
упрощённые экраны «Транспорт» и «Сценарии».

## Документация

- [docs/frontend-guide.md](docs/frontend-guide.md): руководство и список задач
- [docs/api-contract.md](docs/api-contract.md): какие данные нужны интерфейсу (для backend и ML)
- [docs/basemap-plan.md](docs/basemap-plan.md): план подложки Москвы (PMTiles), пока не реализован
- [docs/security.md](docs/security.md): что сделано по безопасности и что нужно на сервере
- [CONTRIBUTING.md](CONTRIBUTING.md): правила работы в команде
- Дизайн: Figma-файл проекта (палитра «Эмаль»)

## Данные и лицензии
Мок-данные (`src/data/mock`) собраны из датасета хакатона, не публикуйте репозиторий открыто без согласия организаторов.
Тайлы OpenStreetMap © участники OpenStreetMap, ODbL.
