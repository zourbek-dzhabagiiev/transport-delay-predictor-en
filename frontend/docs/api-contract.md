# Data contract (frontend ↔ backend ↔ ML)

The frontend reads data through the `DispatcherApi` interface in `src/data/api.ts`. Types: `src/types/domain.ts`.
The history HTTP API is the default. `VITE_API_MODE=mock` turns on the standalone demo (see `.env.example`).

Times are always strings `YYYY-MM-DD HH:MM:SS`, delays are in seconds (`+` late, `−` early).
Responses must be JSON, `Content-Type: application/json`.

| Method | Response | Used by |
|---|---|---|
| `GET /api/v1/snapshot` | `Snapshot`: `snapshotT`, `isMock`, `vehicles[]` | map, vehicle list, KPIs, incident card |
| `GET /api/v1/alerts` | `AlertRecord[]` | log and notifications |
| `GET /api/v1/status` | `SystemStatus`: `connection`, `source`, `lastUpdateAt`, `maeS`, `baselineMaeS` | header, banners, "Forecast error, MAE" KPI |
| `GET /api/v1/what-if` | `WhatIf`: forecast for changed observations | "Scenarios" screen |

## Historical HTTP API (T06)

All three methods accept an optional `at` parameter on the dataset scale. It picks the snapshot for the current request only. Without it, the time set at startup or the first forecast point is used. An invalid `at` value gives HTTP 400 with an `error` field. Commands to run and check are in the [scripts README](../../scripts/README.md#history-http-api).

- In `snapshot`, `snapshotT` equals the chosen time and `isMock` is `false`. For each vehicle with telemetry, the position comes from the last packet with `event_time ≤ snapshotT`. `lastFixAt` holds the time of the last valid GPS packet and may include fractions of a second.
- Since T07, `nextReplayT` holds the nearest forecast point time strictly after `snapshotT`, or `null` at the end of the recording. The player requests that snapshot and the status for the returned `snapshotT`; opening a card does not change the recording time.
- A forecast is available when `(trId, snapshotT)` exactly matches a point in `validate/points.csv`. Then `pointT` equals `snapshotT`, `target` holds the scheduled stop, and `horizonS` is the number of seconds to it, in the interval `(600, 900]`. For other vehicles `pointT`, `curDevS`, `forecastS`, `target` and `horizonS` are `null`. A forecast of `0` means arrival on schedule.
- `probability` estimates the probability that the delay at the target stop is strictly over 120 s, a number from 0 to 1. Without a forecast point it is `null`. [How it is estimated](../../scripts/README.md#probability-of-a-delay-over-120-seconds).
- `devHistory` and `route` are described in "Route and deviation". The explanation fields are described in "Alert explanation".
- In `status`, the `maeS` and `baselineMaeS` values are labeled by `maeScope: "offline"`, `maeSplit: "test"` and `maeSampleCount: 724`. The baseline uses `cur_dev_s`. `lastUpdateAt` matches the time of the chosen snapshot.

### Alerts (T09)

The rule for the history demo: forecast `forecastS > 120` and probability of the event `target_delay_s > 120` of at least 50%. The vehicle's telemetry at the forecast moment is required. The thresholds were chosen for a learning scenario; the quality of the rule for real operation has not been assessed.

The log gets the first matching forecast for each combination of vehicle, stop ID and planned arrival time. A stable `id` is built from these. A record holds `trId`, the trigger time `t`, `targetAddress`, `curDevS`, `forecastS` and `pattern` (the first of `patterns` at the trigger moment, or an empty string). The response contains records with `t ≤ at`, newest first. `active` is true until the planned arrival; after that the record stays in history. Reading the log creates no events.

The frontend requests the log for the time of the accepted snapshot. An alert with the current snapshot's time may open a notification; links from the notification and the log open the card at the trigger moment while the shared recording clock keeps going.

### Degradation (T10)

- An empty snapshot returns HTTP 200 and `vehicles: []`. The time and the ability to go to the next snapshot are passed as usual.
- If the models could not be loaded at startup or forecasts for the recording points could not be computed, `status.connection` is `modelDown`. The snapshot keeps telemetry, `pointT` and the observed `curDevS` at known points. `forecastS`, `probability`, `target` and `horizonS` are `null`; the API log is empty. Models load at startup, so restoring the forecast needs a backend restart with working files.
- If a snapshot or status request fails, the frontend keeps the last accepted snapshot with its time and hides the forecast and its risk. "Try again" requests the same snapshot on which the error occurred.

### Alert explanation (T14)

Filled in for both sources, only if the forecast passes the alert rule. Otherwise, and without a model, the arrays are empty and the other fields are `null`. It uses packets with `event_time ≤ pointT` and the planned timetable.

- `patterns`: "Planned stop not passed" (no pass recorded and the planned time was at least 120 s ago), "Growing delay" (growth of at least 60 s between neighboring passed stops among the last five), "Standing still" (at least 60 s out of 5 minutes), "Low speed" (no more than 8 km/h on average over 5 minutes).
- `reason`: the same observations with numbers. It is not an established cause of the delay.
- `problemSegment` and `problemPath`: the pair of stops with the largest growth in delay and the GPS track between them. If there is no growth but a stop was not passed, it is the stretch from the last passed stop to it (a straight line). Otherwise `null`.
- `factors`: `{label, effectS}`. The contribution of an input is the change in the forecast compared with replacing that input with a typical value. Contributions under 5 s, the horizon and the combined effect of the inputs are gathered in the last line, so the sum equals the rounded `forecastS`.
- `recommendation`: a possible dispatcher action from a fixed rule. It is not sent anywhere.

Stop passes for the explanation are detected from GPS (a 50 m radius in history, the live model's radius in the stream). The historical model takes `cur_dev_s` from the data, so it may differ from the GPS deviations in `reason`.

### Route and deviation (T20)

Filled in for both sources and independent of the model. It uses the planned timetable and GPS packets with `event_time ≤` the snapshot moment (`snapshotT` in history, `pointT` in the stream).

- `route`: the vehicle's scheduled stops from 20 minutes before to 20 minutes after the snapshot moment, in timetable order: `{lat, lon, address, delayS?, forecast?}`. The address may be an empty string. Stops are joined by straight lines, not road geometry.
- `delayS` refers to the segment that ends at this stop. Without `forecast` it is the GPS deviation at the moment of passing. With `forecast: true` it is the forecast `forecastS`: such segments run from the last passed stop to the target stop. The model forecasts only the target stop, with no separate estimates for the ones in between. No field: the segment delay is unknown.
- `devHistory`: `{t, devS}` for stops passed according to GPS in the last 30 minutes. `t` is the passing time. Passes that contradict the timetable order (a match from another visit) are not shown. In history `curDevS` comes from the dataset and may differ from the last `devHistory` point.

## Live source (T13)

All three methods accept `source=history` (default) or `source=emulator`. With `emulator`, the `at` parameter is not allowed (HTTP 400): only the current stream state is returned.

- `snapshotT` is the latest `event_time` among devices, an empty string before the first packet. `nextReplayT` is `null`.
- Each vehicle has its own `pointT`, the time of its last packet. The forecast uses only packets with `event_time ≤ pointT` and the plan.
- `liveStatus`: `ready`, `stale_gps`, `no_passed_stop`, `no_target` or `no_signal` (no packets for more than 120 s by the server clock).
- `status.connection` is `offline` while there are no packets or all devices are silent.
- Alert `id` starts with `live:`. The frontend polls the three methods every 2 s; a link from an alert opens the current state of the vehicle.

## What if (T24)

`GET /api/v1/what-if?trId=7001&curDevS=0&meanSpeedKmh=25&idleS=0` recalculates one vehicle's forecast with the same model and replaced observations. Only `trId` is required. `source` and `at` work as in `snapshot`.

| Parameter | What it replaces | Range |
| --- | --- | --- |
| `curDevS` | deviation at the last stop, s | −3600…3600 |
| `meanSpeedKmh` | average speed over 5 minutes, km/h | 0…120 |
| `idleS` | idle time over 5 minutes, s | 0…300 |

Response: `{trId, pointT, target, inputs, base, changed}`. `inputs` are the observed values of the three inputs, `base` is the forecast from them (`{forecastS, probability}`, the same as in `snapshot`), `changed` is the forecast after replacement. Without a forecast (unknown vehicle, no forecast point, silent device, model not loaded) everything except `trId` is `null`, with status 200. A value out of range or an unknown parameter gives HTTP 400.

Assumptions:

- This estimates "what the model would predict with these observations", not the measured effect of an action. The model knows no causal links.
- Inputs you do not set stay as they are, although in reality speed, idle time and deviation are linked. Combinations absent from the training data are possible.
- The deviation sets the vehicle's position on the planned path, so leg features are recalculated along with `curDevS`. In the stream the median deviation shifts by the same amount. The age of the pass and the stop's overdue time do not change.
- The model is stepwise: a small change may not move the forecast, or may move it in an unexpected direction. The mean error of the forecast itself is in `status.maeS`; a difference smaller than that should not be treated as significant.
- A spare vehicle, a new headway and a detour cannot be expressed through the model inputs, so their effect is not estimated.

## Vehicle (one vehicle at the forecast moment)
`trId`, `pointT`, `locationValid`, `lat`, `lon`, `heading`, `speedKmh`, `lastFixAt`, `curDevS` (delay at the last stop, `cur_dev_s`),
`forecastS` (forecast for the target stop 10 to 15 min ahead), `target{stopId,address,lat,lon,plannedAt}`, `devHistory[]`, `route[]`.

Rules:
- If `locationValid=false`, coordinates, heading and speed may be `null`, and the frontend shows "No coordinates".
- No leakage: the forecast for moment `T` uses only data with `event_time ≤ T`.
- `connection`: `online | degraded | offline | modelDown`. With `modelDown` the frontend shows current deviations without a forecast.

## What the data does not have (the frontend accounts for this)
The dataset has no route numbers or fleet numbers: there is a `tr_id` and a stop address. It has no established causes of delays, so `reason` lists only observations.
