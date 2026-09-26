# Контракт данных (frontend ↔ backend ↔ ML)

Экраны читают данные только через `src/data/api.ts` (интерфейс `DispatcherApi`). Типы: `src/types/domain.ts`.
Пока backend нет, работает `mockApi` (данные из настоящего датасета, `npm run mock`). Чтобы переключиться на
реальный backend: `VITE_API_MODE=http` и `VITE_API_BASE_URL` (см. `.env.example`).

Время везде строкой `YYYY-MM-DD HH:MM:SS`, задержки в секундах (`+` опоздание, `−` опережение).
Ответы должны быть JSON, `Content-Type: application/json`.

| Метод | Ответ | Кому нужен |
|---|---|---|
| `GET /api/v1/snapshot` | `Snapshot`: `snapshotT`, `isMock`, `vehicles[]` | карта, список ТС, KPI, карточка инцидента |
| `GET /api/v1/alerts` | `AlertRecord[]` (история и активные) | экран «Алерты» |
| `GET /api/v1/status` | `SystemStatus`: `connection`, `source`, `lastUpdateAt`, `maeS`, `baselineMaeS` | шапка, баннеры, KPI «Ошибка прогноза» |

## Vehicle (одно ТС на момент прогноза)
`trId`, `pointT`, `locationValid`, `lat`, `lon`, `heading`, `speedKmh`, `lastFixAt`, `curDevS` (задержка на последней остановке, `cur_dev_s`),
`forecastS` (прогноз на целевую остановку через 10-15 мин), `target{stopId,address,lat,lon,plannedAt}`, `devHistory[]`, `route[]`.

Правила:
- Если `locationValid=false`, координаты, курс и скорость могут быть `null`, фронтенд покажет «Нет координат».
- Анти-утечка: прогноз для момента `T` строится только по данным `event_time ≤ T`.
- `connection`: `online | degraded | offline | modelDown`. При `modelDown` фронтенд показывает текущие отклонения без прогноза.

## Чего пока нет в данных (фронтенд это учитывает)
Номера маршрута, номера борта и названий остановок в датасете нет: есть `tr_id` и адрес остановки. Вероятность задержки,
причина и рекомендация приходят от ML-модуля: это его задача, пока показываются заглушки.
