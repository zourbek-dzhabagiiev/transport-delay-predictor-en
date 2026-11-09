# Контракт данных (frontend ↔ backend ↔ ML)

Фронтенд читает данные через интерфейс `DispatcherApi` в `src/data/api.ts`. Типы: `src/types/domain.ts`.
По умолчанию работает исторический HTTP API. `VITE_API_MODE=mock` включает автономное демо (см. `.env.example`).

Время везде строкой `YYYY-MM-DD HH:MM:SS`, задержки в секундах (`+` опоздание, `−` опережение).
Ответы должны быть JSON, `Content-Type: application/json`.

| Метод | Ответ | Кому нужен |
|---|---|---|
| `GET /api/v1/snapshot` | `Snapshot`: `snapshotT`, `isMock`, `vehicles[]` | карта, список ТС, KPI, карточка инцидента |
| `GET /api/v1/alerts` | `AlertRecord[]` (история и активные, запланировано на T09) | экран «Алерты» |
| `GET /api/v1/status` | `SystemStatus`: `connection`, `source`, `lastUpdateAt`, `maeS`, `baselineMaeS` | шапка, баннеры, KPI «Ошибка прогноза» |

## Исторический HTTP API (T06)

Оба реализованных метода, `snapshot` и `status`, принимают необязательный параметр `at` на шкале датасета. Он выбирает срез только для текущего запроса. Без параметра используется заданное при запуске время или первая прогнозная точка. Неверное значение `at` даёт HTTP 400 с полем `error`. Команды запуска и проверки приведены в [инструкции к скриптам](../../scripts/README.md#http-api-истории).

- В `snapshot` поле `snapshotT` равно выбранному времени, а `isMock` равно `false`. Для каждого ТС с доступной телеметрией позиция берётся из последнего пакета с `event_time ≤ snapshotT`. `lastFixAt` содержит время последнего валидного GPS-пакета и может включать доли секунды.
- Начиная с T07 `nextReplayT` содержит ближайшее время прогнозной точки строго позже `snapshotT`, или `null` в конце записи. Плеер запрашивает этот срез и статус на возвращённый `snapshotT`; открытие карточки не меняет время записи.
- Прогноз доступен в точном совпадении `(trId, snapshotT)` с точкой из `validate/points.csv`. Тогда `pointT` равно `snapshotT`, `target` содержит плановую остановку, а `horizonS` — число секунд до неё в интервале `(600, 900]`. Для остальных ТС `pointT`, `curDevS`, `forecastS`, `target` и `horizonS` равны `null`. Прогноз `0` означает прибытие по графику.
- В T06 поля `probability`, `reason`, `problemSegment` и `recommendation` равны `null`, а `patterns`, `devHistory` и `route` содержат пустые массивы.
- В `status` значения `maeS` и `baselineMaeS` подписаны полями `maeScope: "offline"`, `maeSplit: "test"` и `maeSampleCount: 353`. Базовый прогноз использует `cur_dev_s`. `lastUpdateAt` совпадает со временем выбранного среза.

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
