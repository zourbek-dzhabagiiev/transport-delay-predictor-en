# Demo: telemetry, forecast, alert

**Data.** The demo, the tests and the models in `models/` run on synthetic telemetry and a synthetic timetable. [scripts/generate_data.py](scripts/generate_data.py) creates them in `demo-data/` (the format is described in [docs/demo-data.md](docs/demo-data.md)). Routes, stops, identifiers and tracks are invented. The quality figures below are measured on synthetic data unless stated otherwise. They check that the whole pipeline works and do not estimate quality in real service. The Docker image creates this data during the build. Without Docker you create it once:

```bash
python3 -m scripts.generate_data
```

Run commands from the project root.

## Running in Docker

You only need Git and Docker with Compose, not Python or Node.js. From the project root:

```bash
docker compose up --build
```

The first build pulls base images and npm packages. The map opens at [127.0.0.1:8080](http://127.0.0.1:8080/), the API is on `127.0.0.1:8000` and the NDTP receiver on `127.0.0.1:9201`. If a port is taken, change it with `WEB_PORT`, `API_PORT` or `NDTP_PORT`. Stop with `Ctrl+C`, remove the containers with `docker compose down`.

The scenarios below work the same way, only the map address differs. To restart the API use `docker compose restart api`, and send the track from inside the container:

```bash
docker compose exec api python -m scripts.replay_ndtp --delay-s 0.02
```

## Running without Docker

| For | Install |
| --- | --- |
| API, NDTP receiver, Python tests | Python 3.10 or newer, standard library only |
| Map | Node.js 22 or newer and npm. Package versions are pinned in `frontend/package-lock.json` |
| Retraining the models | Python 3.12 and the packages from [requirements-train.txt](requirements-train.txt) |

Ports 8000 (API), 9201 (NDTP) and 5173 (Vite) must be free. You can check with:

```bash
ss -ltn | grep -E ':(8000|9201|5173)\b'
```

Empty output means the ports are free. macOS has no `ss`: use `lsof -iTCP -sTCP:LISTEN -nP | grep -E ":(8000|9201|5173)"`. If 8000 is taken, start the API with `--port 8100` and change the proxy port in `frontend/vite.config.ts` for the time being. Otherwise the map will query someone else's server.

## Setup

Clone the repository:

```bash
git clone https://github.com/zourbek-dzhabagiiev/transport-delay-predictor-en.git
```

In the first terminal:

```bash
cd transport-delay-predictor-en
python3 -m scripts.generate_data
python3 -B -m backend.api
```

In the second:

```bash
cd transport-delay-predictor-en
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open [the map](http://127.0.0.1:5173/). Do not reload the page until the end of the scenario: a reload returns the recording time to `07:30:00` and the source to "History". Move between screens with the menu and the cards.

## Historical scenario

Data: the synthetic telemetry in `demo-data/validate/traffic.csv`, March 6, 2026. Demo vehicle 7001 stops for about 4.5 minutes at 07:36, then drives slowly.

1. On the map the source is "History", the recording time is `07:30:00`, and "Vehicles with forecast" shows "15 of 16".
2. Open vehicle **7001**. The target stop is "Ice Rink", the horizon 12 min, the forecast about 0 s, the probability 9%. There is no alert for this vehicle because the forecast is not over 2 min (the log holds two alerts for other vehicles at this moment). The map shows the route through the scheduled stops: solid segments are colored by the GPS deviation, the dashed line to the target stop by the forecast, and gray segments have no estimate. The card has a deviation chart for the last 30 minutes.
3. Press "Next snapshot" twice. At `07:40:00` the forecast is about +3 min 23 s with 99% probability, the patterns are "Growing delay", "Standing still" and "Low speed", and the problem segment is “Sunny Hill” – “Birch Grove”. An alert appears. One more step: at `07:45:00` the forecast is about +4 min 57 s with 99% probability, the target stop is "Observatory", and the segment is “Art School” – “Walnut Garden”.
4. Open "Alerts" in the menu. At `07:45:00` the "Active" tab lists 11 alerts and "History" lists 13. Two of them are for vehicle 7001.

The second case shows an explanation for a stop that was not passed on time. Open [the card of vehicle 7012 at 08:55](http://127.0.0.1:5173/incident/7012?at=2026-03-06+08%3A55%3A00): patterns "Planned stop not passed", "Growing delay", "Standing still" and "Low speed", segment “Star Block” – “Blacksmith Quarter”, forecast about +6 min 17 s.

## Live scenario

The data path: an NDTP packet over TCP, matching to the timetable by GPS, features, the live model, the alert rule, the map.

1. Restart the API: it remembers the latest time of each device.
2. On the map, switch the source to "Emulator". A message says there are no packets yet.
3. In a third terminal, send the recorded track:

```bash
python3 -B -m scripts.replay_ndtp --delay-s 0.02
```

4. Expected line: `Sent 466 packets for vehicle 7001, unit 500001`. Vehicle 7001 appears on the map with a notification about the new alert.
5. The card shows the target stop "River Steps", a forecast of about +4 min 14 s, 94% probability and the segment “Art School” – “Walnut Garden”.
6. "Alerts" has six active records for vehicle 7001, the latest at `07:44:03`.

After 120 seconds without packets the card hides the forecast. This is expected.

The same result without a browser:

```bash
curl -fsS 'http://127.0.0.1:8000/api/v1/snapshot?source=emulator'
```

```bash
curl -fsS 'http://127.0.0.1:8000/api/v1/alerts?source=emulator'
```

`scripts.replay_ndtp` plays the part of the device: it sends the recorded track as NDTP 6.2 frames built to the specification. This version has not been tried with a real tracker or a third-party emulator.

## How quality was measured

The metric is MAE, the mean absolute error of the delay forecast in seconds. Forecast points and answers come from `demo-data/labels`. Training uses `train` (three synthetic days), evaluation uses `test` (the fourth day). The model and its settings are chosen by five-fold cross-validation on `train`, grouped by vehicle: each vehicle's forecasts are checked by a model that has not seen its points. `test` takes no part in the choice.

The candidates are median linear regression and CatBoost (depth 4 or 6, 300 or 1000 trees, MAE loss), each with and without leg features. Leg features describe the planned path from the vehicle's position at `T` to the target stop: number of stops, length, longest leg and timetable speed. The position is taken from the timetable and the current deviation; actual arrivals are not used.

**What it was measured on.** All tables refer to the models in `models/` and can be reproduced with the commands in "Checks". The generator sets delays through the timetable speed of each leg, dwell times and random incidents, so leg features predict them easily. The gap to the simple rules below shows that training and inference work and says nothing about quality in real service.

**Historical model** (724 `test` points):

| Forecast | CV on `train`, s | MAE on `test`, s |
| --- | ---: | ---: |
| Always on schedule (`0`) | | 102.06 |
| Constant: median delay on `train` (best simple rule) | | 84.28 |
| Carry `cur_dev_s` forward | 93.17 | 98.94 |
| Linear regression | 74.22 | 78.01 |
| CatBoost | 70.18 | 72.59 |
| Linear regression with leg features | 62.50 | 60.17 |
| CatBoost with leg features (**chosen**) | **57.08** | **56.94** |

**Live model** (724 `test` points, a 50 m matching radius chosen by cross-validation):

| Forecast | CV on `train`, s | MAE on `test`, s |
| --- | ---: | ---: |
| Carry the GPS deviation forward | | 108.29 |
| Always on schedule (`0`) | | 102.06 |
| Constant: median delay on `train` (best simple rule) | | 84.28 |
| Linear regression, deviation history | 74.07 | 78.09 |
| CatBoost, deviation history | 68.38 | 70.50 |
| CatBoost with leg features | 58.32 | 57.35 |
| CatBoost with history and leg features (**chosen**) | **56.86** | **56.80** |

**Probability** (Brier score on `test`, lower is better; the event rate on `train` gives 0.199):

| Mode | Table by deviation | Table by forecast (**chosen**) |
| --- | ---: | ---: |
| History | 0.177 | **0.144** |
| Live stream | 0.187 | **0.144** |

The mean signed error of the historical model is −30.50 s, and MAE on the 198 `test` points delayed by more than 120 s is 134.03 s: the model underestimates a sharp rise in delay even on synthetic data.

## Model limits

- The model still underestimates a sharp rise in delay. The mean signed error and the MAE on points delayed by more than 120 s are given above.
- The contributions on the card are the change in the forecast when one input is replaced with a typical value. CatBoost accounts for inputs jointly, so the contributions do not add up exactly and the remainder is shown on its own line.
- Every probability range above 120 s gives at least 54% in history mode and 51% in the live stream. So the "probability of 50% or more" condition currently rejects no forecast over 120 s, and the forecast alone decides the alert.
- GPS matching can credit a stop from another visit of the route. The problem segment drops pairs that are out of timetable order; the live model does count such passes.
- The pattern thresholds in `ml/explain.py` and the alert rule (forecast over 120 s, probability of 50% or more) were chosen by hand. The rate of false and missed alerts has not been measured.
- A device without a recorded track does not know its route: the coordinates for the forecast come from the recording. If a sender puts its own current time in the packet while the timetable is for another date, shift the time with `--ndtp-clock`.
- The receiver drops packets with coordinates outside ±90/±180 and packets more than 5 minutes ahead of the server clock, and logs this. Old packets are accepted so that replaying a recording works. As a result, a packet with today's date from the same device will hide the recorded track until the API restarts.
- An NDTP connection without data closes after 120 s, and there are at most 256 simultaneous connections. A device's GPS track is kept for the last 6 hours.
- An unusable live model (`--live-model-path`, `--probability-model-path`) is detected at startup: in "Emulator" mode (the live NDTP stream) the status is "Model unavailable", while telemetry and the map keep working. If the calculation fails on a particular packet, the vehicle stays on the map without a forecast or without an explanation, the NDTP connection is kept and the error is logged.
- Stream state and the live alert log are kept in memory and are lost when the API restarts.
- In the alert log, "Pattern" is recorded at the moment the alert fired, while the card of a live alert shows the current state.
- The route on the map joins the scheduled stops with straight lines and covers 20 minutes before and after the snapshot. Deviations on segments and on the chart are estimated from GPS.
- The map uses public OpenStreetMap tiles, meant for demos only, and will not load offline. The invented stops do not match the real streets under them.

## Conclusions

- The whole path from a telemetry packet to an alert on the map works: NDTP intake, timetable matching, forecast, probability, alert and a card with an explanation.
- On synthetic data CatBoost with leg features gets an MAE of 56.94 s, against 84.28 s for the constant and 98.94 s for carrying the current deviation forward. The live model on the GPS deviation is about the same: 56.8 s.
- These figures check the pipeline. The generator sets how features relate to delay, so on real data the result will differ and the model has to be retrained and checked again.
- Next steps: improve stop matching to take the route visit into account, and test the model on another day and other routes.

## Checks

[CI](.github/workflows/ci.yml) runs the tests, the baselines and the CSV check on every push on Python 3.10 and 3.12, creating the synthetic data first. Retraining is not part of CI. The saved models are trained on synthetic data (`python3 -m scripts.generate_data`, then the retraining commands below, `--seed 25`).

Backend and ML tests need the data from `python3 -m scripts.generate_data`. Expected: `OK` (57 tests).

```bash
python3 -B -m unittest backend.test_{alerts,api,explain,history,live,matching,ndtp,whatif} ml.test_{boundary,features,models,route}
```

Frontend (33 tests, types, linter, build):

```bash
npm --prefix frontend test
```

```bash
npm --prefix frontend run lint
```

```bash
npm --prefix frontend run build
```

Baselines and CSV (expected: `285 valid predictions, 53 negative`):

```bash
python3 -m scripts.evaluate_baseline
```

```bash
python3 -m scripts.generate_submission
```

```bash
python3 -m scripts.generate_submission --check
```

Retraining without overwriting the saved models. First the environment:

```bash
python3 -m venv .venv
```

```bash
.venv/bin/python -m pip install -r requirements-train.txt
```

On Debian and Ubuntu the first command needs the `python3.12-venv` package. With [uv](https://docs.astral.sh/uv/) you can do without it: `uv venv --python 3.12 .venv`, then `uv pip install -r requirements-train.txt --python .venv/bin/python`.

```bash
.venv/bin/python -m scripts.train_regression --model-out /tmp/regression.json
```

```bash
.venv/bin/python -m scripts.train_live --model-out /tmp/regression_live.json
```

```bash
.venv/bin/python -m scripts.train_probability --model-out /tmp/probability.json --live-model-out /tmp/probability_live.json
```

The commands print the MAE and Brier scores from the tables above. Training both regressions takes several minutes.

The degradation check (source loss, empty snapshot, model failure) is described in [scripts/README.md](scripts/README.md#degradation-check).
