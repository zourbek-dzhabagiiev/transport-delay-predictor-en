# Offline forecast evaluation

The data for all scripts comes from `python3 -m scripts.generate_data` (synthetic, in `demo-data/`, described in [docs/demo-data.md](../docs/demo-data.md)). The `DATASET_DIR` variable points to another directory.

From the project root, run `python3 -m scripts.evaluate_baseline`. The script uses the Python standard library and reads `demo-data/labels/labels_test.csv`.

`T` is the forecast moment for a given vehicle. The target is already set by the `target_stop_id` and `target_time_begin` fields. It is the first stop with a planned arrival in the window `(T + 10 minutes, T + 15 minutes]`. The target delay `target_delay_s` is the actual arrival time minus the planned one, in seconds.

The script compares two rules on the same forecast points. The first always predicts arrival on schedule (`0`). The second carries the deviation `cur_dev_s` from the last passed stop, known at `T`, forward to the target stop. MAE is the mean of `|actual − forecast|` in seconds. Lower is better.

## Data split

- `train` is used for training, with the target variable from `labels_train.csv`. Neither baseline needs training.
- `test` is used for local evaluation. `target_delay_s` from `labels_test.csv` is needed only to compute the error.
- `validate` is used to produce forecasts for `validate/points.csv`. The telemetry of `test` and `validate` is the same, and the actual arrival at the `validate` target points is present in the schedules that include actual times. These actual values are excluded when forecasts are prepared.

Features may use `cur_dev_s`, the planned timetable and packets with `event_time ≤ T`. The actual arrival time (`time_fact_begin`), the target delay (`target_delay_s`) and its class (`target_class`) are excluded from the forecast inputs.

## Movement features

`python3 -m scripts.build_features train` prints CSV to standard output. The argument can be `test` or `validate` instead. From Python, use `iter_feature_rows(split)` from `ml`. The function `build_features(at_ns, samples)` computes the features for one vehicle from already parsed packets.

The script keeps the order of the forecast points and takes `target_stop_id`, `target_time_begin` and `cur_dev_s` from the input row. `horizon_s` is the difference between the planned arrival and `T` in seconds. For training and evaluation the target delay can be joined separately by `sample_id`.

For each vehicle we take the packets in the window `[T − 5 minutes, T]`, inclusive. Timestamps are compared to the nanosecond. A packet has valid GPS when `location_valid=True` and the coordinates are filled in.

| Feature | Calculation | When the value is missing |
| --- | --- | --- |
| `mean_speed_kmh` | Mean over timestamps with valid GPS and a finite non-negative speed. When one timestamp has several speeds, we take the median. | No speed was observed. |
| `idle_s` | Sum of the intervals between neighboring packet timestamps where both speeds are valid and no higher than 2 km/h. Intervals up to 30 seconds count, and we do not skip over timestamps without a valid speed. | There is no interval of up to 30 seconds with speeds at both ends. Zero means there was such an interval but no standing was observed. |
| `gps_age_s` | Seconds from the `event_time` of the last packet with valid GPS to `T`. We use the shared `event_time` scale: in `train` the `gps_time` field can be well behind or ahead of the packet timestamp. | There is no valid GPS in the window. |

Missing values are `None` in Python and empty fields in CSV. `python3 -m unittest ml.test_features` checks the window boundaries, a future packet and missing GPS.

## Training the delay regression

From the project root, run:

```sh
.venv/bin/python -m scripts.train_regression
```

Tested with Python 3.12. Dependency versions are pinned in [requirements-train.txt](../requirements-train.txt). If you do not have the environment yet, run `python3 -m venv .venv`, then `.venv/bin/python -m pip install -r requirements-train.txt`. The backend and CSV generation need only Python 3.10 or newer.

The script compares the zero forecast, carrying `cur_dev_s` forward, median linear regression and CatBoost, with and without leg features, by cross-validation on `train` grouped by vehicle. Missing values are filled with the feature medians from `train`. The results table and conclusions are in [docs/ml.md](../docs/ml.md). The current choice is CatBoost with leg features: 56.94 s on the synthetic `test` split against 98.94 s for `cur_dev_s`.

Leg features are computed by `segment_features` from `ml`, one function for both training and inference: `seg_stops`, `seg_dist_m`, `seg_max_gap_s`, `seg_speed_kmh`.

The command saves the trees, the fill values, the offline evaluation on `test` and 156 reference forecasts from CatBoost itself to [`models/delay_regression.json`](../models/delay_regression.json). The `ml.test_models` test checks the pure Python calculation against them. Override the path with `--model-out`. For inference, pass a feature row and the loaded dictionary to `predict_delay(row, model)` from `ml`; the standard library is enough. The result is a signed delay in seconds.

`.venv/bin/python -m scripts.ml_report` redraws the charts in `docs/img/` and prints the error breakdown for [docs/ml.md](../docs/ml.md).

## Forecast CSV for validate

From the project root, run:

```sh
python3 -m scripts.generate_submission
python3 -m scripts.generate_submission --check
```

The first command applies the saved model to the `validate` points and writes `submission.csv` into the data directory (`demo-data/submission.csv`). Forecasts are written as signed seconds with no extra rounding. Use `--output` for another CSV path.

The second command checks UTF-8, the `sample_id;prediction` header, coverage of the IDs from `demo-data/validate/points.csv` without duplicates, and that all forecasts are finite. For the current model the expected message is `285 valid predictions, 53 negative`.

## Probability of a delay over 120 seconds

From the project root, run `.venv/bin/python -m scripts.train_probability`. The script takes its settings from the saved regressions and writes two tables: the [history one](../models/delay_probability.json) and the [live one](../models/delay_probability_live.json). Change the paths with `--model-out` and `--live-model-out`.

For the event `target_delay_s > 120` the estimate is the share of such late arrivals on `train` within one of five ranges of the input, in seconds: `≤ 0`, `(0, 60]`, `(60, 120]`, `(120, 180]`, `> 180`. The input (delay forecast or current deviation) is chosen by Brier score in cross-validation grouped by vehicle. The forecast was chosen. The table by forecast is built on forecasts for vehicles that did not take part in training the regression. The results are in [docs/ml.md](../docs/ml.md).

For vehicle 7001 in the first snapshot (`07:30:00`) the expected value is `probability ≈ 0.088` (9% on the card).

## Replaying history

From the project root, run:

```sh
python3 -B -m backend.history --at '2026-03-06 07:35:00' --step-s 300 --steps 2 --vehicle 7001
python3 -B -m unittest backend.test_history
```

The first command prints one JSON snapshot per step. Expect two snapshots of vehicle `7001`:

| Snapshot time `T` | Packet `event_time` | Latitude | Longitude |
| --- | --- | ---: | ---: |
| `2026-03-06 07:35:00` | `2026-03-06 07:34:50.148038` | 43.713849 | -79.4063706 |
| `2026-03-06 07:40:00` | `2026-03-06 07:39:46.278291` | 43.7162548 | -79.4079535 |

Drop `--vehicle 7001` to see every vehicle that had sent at least one packet by the snapshot time. By default the source reads `demo-data/validate/traffic.csv`. `--traffic` points to another CSV with the same schema.

`HistorySource.snapshot(at_ns)` from `backend.history` takes a moment on the dataset scale, obtained with `parse_timestamp_ns(T)`. For each vehicle the source picks the last packet with `event_time ≤ T`; for equal timestamps, the last line in the file. If the GPS in that packet is invalid, coordinates, speed and heading are absent. The `event_time` field tells you the age of the packet.

The test covers an unsorted CSV, including a packet exactly at `T`, excluding a packet one nanosecond later, invalid GPS and going back to an earlier time. The expected result is `OK`.

## History HTTP API

From the project root, run `python3 -B -m backend.api`. In another terminal, run:

```sh
curl -fsS http://127.0.0.1:8000/api/v1/snapshot
curl -fsS -G http://127.0.0.1:8000/api/v1/snapshot --data-urlencode 'at=2026-03-06 07:40:00'
curl -fsS http://127.0.0.1:8000/api/v1/status
curl -fsS -G http://127.0.0.1:8000/api/v1/alerts --data-urlencode 'at=2026-03-06 07:45:00'
```

In the first response `snapshotT` is `2026-03-06 07:30:00`. Vehicle `7001` has the target stop "Ice Rink" with a planned arrival at `07:42:00`, a horizon of 720 s and a forecast of about −0.16 s. In the second response (`07:40:00`) the forecast for this vehicle is about +202.95 s to the target "Health Clinic" at `07:52:00`, horizon 720 s. The status is expected to show `source: "history"`, `maeScope: "offline"`, `maeSplit: "test"`, a model MAE of about 56.94 s and a `cur_dev_s` MAE of about 98.94 s (724 synthetic `test` points).

A request to `/alerts` at `07:45:00` returns 13 records, 11 active, two of them for vehicle `7001` (stops "Observatory" and "Health Clinic"). Repeating the request returns the same records with the same `id`. At `07:30:00` there are two records.

All three methods accept `at`. Without it the server uses the time of the first forecast point, or the time given at startup with `--at`. A request with `at` picks the snapshot for that request only. If a vehicle has telemetry for the chosen time but no forecast point, it stays in the response with `forecastS: null`. The response fields are described in the [API contract](../frontend/docs/api-contract.md#historical-http-api).

### Degradation check

From the project root, start the backend; from `frontend/`, run `npm run dev`. Open [the map](http://127.0.0.1:5173/) in Google Chrome. Before each run with different parameters, stop your previous backend process.

1. **Source loss.** Run `python3 -B -m backend.api` and open the card of vehicle 7001 from the list on the map at `07:30:00`. Stop the backend and press "Next snapshot". The card keeps the measured deviation, while the forecast and probability disappear. A banner shows the time of the last snapshot received. Start the backend again and press "Try again". At `07:35:00` the card shows a forecast of about +27 s and 12% probability.
2. **Empty snapshot.** Run `python3 -B -m backend.api --at '2026-03-05 00:00:00'` and reload the map. The list says "No vehicles in this snapshot." and the system stays online. Press "Next snapshot" to see the vehicles at `07:30:00`.
3. **Model failure.** Run `python3 -B -m backend.api --at '2026-03-06 07:45:00' --model-path models/missing.json` and reload the map. Open the card of vehicle 7001. You see the model banner and the deviation at the last stop. There is no forecast or probability, and the log says alerts are unavailable. Start the backend with the usual command and press "Check again" in the same tab. The card gets back the forecast and probability at `07:45:00`. "Next snapshot" moves time forward.

From the project root, `python3 -B -m unittest backend.test_api` checks the API response for an empty snapshot and that telemetry with the measured deviation survives a missing model file.

## Receiving live NDTP telemetry

All commands run from the project root. Test:

```sh
python3 -B -m unittest backend.test_ndtp
```

Expected: `OK` (8 tests). The tests use the bytes of a handshake and a realtime packet from synthetic device 500001. They check frame parsing when reading three bytes at a time, several frames in one stream, a break in the middle of a frame, CRC, and binding a packet to the device from the handshake.

For a live check, start the receiver in the first terminal:

```sh
python3 -B -m backend.ndtp
```

In the second terminal, send the track of demo vehicle 7001 (needs the data from `python3 -m scripts.generate_data`):

```sh
python3 -B -m scripts.replay_ndtp --delay-s 0.05
```

The receiver terminal should show `Handshake accepted: unit_id=500001`, then JSON for each packet: `unit_id`, `timestamp` (Unix seconds from the packet), `lat`, `lon`, `location_valid`, `speed_kmh` and `heading_deg`. Stop the receiver with `Ctrl+C`. Any other NDTP 6.2 sender connects the same way: address `127.0.0.1:9201`, first cell of the packet `G6CellNav00`.

The `backend.ndtp` module yields `Telemetry` events from `read_telemetry(stream)`. Use the coordinates for geographic calculations only when `location_valid: true`. TCP can deliver one frame in pieces or several in a row, so the receiver reads the NPL header first, then the length it states. The CRC covers NPH and the whole body, although only the first `G6CellNav00` cell is decoded from the body.

## Matching the stream to the timetable

From the project root, start the receiver with matching in the first terminal and the track player in the second:

```sh
python3 -B -m backend.matching
```

```sh
python3 -B -m scripts.replay_ndtp
```

By default the track of vehicle 7001 for 06:00 to 07:45 on March 6, 2026 is sent. For each packet the receiver prints JSON with a status: `unknown_unit`, `stale_gps`, `no_passed_stop`, `no_target` or `ready`. Tests: `python3 -B -m unittest backend.test_matching`.

The deviation is computed only from packets before `T` and the planned timetable. It differs from the dataset's `cur_dev_s`, which is taken from the last stop by plan, even if the vehicle reaches it after `T`.

The live model is trained separately and does not change the model for `submission.csv`:

```sh
.venv/bin/python -m scripts.train_live
```

The environment is the same as for `train_regression`. The script chooses the radius, model type and features by cross-validation on `train` grouped by vehicle and saves `models/delay_regression_live.json`. Run `train_probability` again after it.

## Live forecast

`backend.api` starts both the HTTP API and the NDTP receiver on `127.0.0.1:9201` (`--ndtp-port`, `--ndtp-host`). Do not run a separate `backend.matching` on the same port meanwhile. From the project root:

```sh
python3 -B -m backend.api
```

In a second terminal run `npm run dev` from `frontend/`, open [the map](http://127.0.0.1:5173/) and switch the source to "Emulator" (the interface's name for the live NDTP stream). The switch holds until you reload the page. Then send the track of vehicle 7001:

```sh
python3 -B -m scripts.replay_ndtp --delay-s 0.02
```

Expected: vehicle 7001 on the map, the target stop "River Steps" on the card, a forecast of about +4 min 14 s, 94% probability, a toast and six active alerts in the log. Restart the backend before a second run: it remembers the latest time of each device.

The same through the API:

```sh
curl -fsS 'http://127.0.0.1:8000/api/v1/snapshot?source=emulator'
curl -fsS 'http://127.0.0.1:8000/api/v1/status?source=emulator'
curl -fsS 'http://127.0.0.1:8000/api/v1/alerts?source=emulator'
```

The backend skips packets from unknown devices and logs them. If a sender puts its own current time in the packet while the timetable is for March 2026, start the API with `--ndtp-clock '2026-03-06 07:15:00'`: the first packet from a known device gets that time, and later differences are preserved (`--ndtp-speed` sets the rate).

If a device is silent for more than 120 seconds by the server clock, its forecast is hidden. Limitations: the probability comes from a separate table over the live model's forecast; the MAE in the status refers to 724 `test` points, and its baseline is the GPS deviation carried forward to the target. Stream state lives in the process memory.

Tests of the live path: `python3 -B -m unittest backend.test_live`.

## Alert explanation

Tests and the case they check (vehicle 7001 at 07:45, segment “Art School” – “Walnut Garden”), from the project root:

```sh
python3 -B -m unittest backend.test_explain
```

In the browser: run `python3 -B -m backend.api` and `npm run dev` from `frontend/`, open [the card](http://127.0.0.1:5173/incident/7001?at=2026-03-06+07%3A45%3A00). For the live source, repeat the commands from the "Live forecast" section, switch to "Emulator" and open the alert for vehicle 7001.

All tests:

```sh
python3 -B -m unittest backend.test_{alerts,api,explain,export_demo,history,live,matching,ndtp,whatif} ml.test_{boundary,features,models,route}
```
