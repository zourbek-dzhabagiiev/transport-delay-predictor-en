# How the delay forecast works

**Every figure here comes from synthetic data.** The generator [scripts/generate_data.py](../scripts/generate_data.py) invented the routes, the tracks and the delays, and it also decided how the features relate to delay. The figures show that the pipeline from telemetry to forecast works. They say nothing about quality on real transit.

## Task and metric

At time `T` we have the telemetry packets with `event_time ≤ T` and the planned timetable. The goal is to predict how many seconds late the vehicle will be at the first stop planned in the window `(T+10 min, T+15 min]`. A positive value means late, a negative one means ahead of the timetable.

The metric is MAE, the mean absolute error in seconds. The model also estimates the probability that the delay exceeds 2 minutes, scored with the Brier score (the mean squared gap between probability and outcome).

## Data

There are 4 loop routes and 16 vehicles. Packets arrive every 12 to 15 seconds, and about 2% have no valid coordinates. Delays come from legs with an optimistic timetable speed, rush-hour congestion and random halts. The file formats are described in [demo-data.md](demo-data.md).

| Split | Days (2026) | Forecast points | Use |
| --- | --- | ---: | --- |
| `train` | March 2 to 4 | 2172 | training and model choice |
| `test` | March 5 | 724 | evaluation |
| `validate` | March 6 | 285 | demo and CSV, no answers |

Forecast points come every 5 minutes. A delay over 2 minutes happens in 25% of `train` points and 27% of `test` points.

## Features

Movement over the last 5 minutes ([ml/features.py](../ml/features.py)):

| Feature | Meaning |
| --- | --- |
| `cur_dev_s` | deviation at the last stop passed |
| `horizon_s` | seconds until the planned arrival at the target stop |
| `mean_speed_kmh` | mean speed over valid packets |
| `idle_s` | standing time: neighboring packets at most 30 s apart, both at 2 km/h or less |
| `gps_age_s` | age of the last valid coordinates |

The planned leg still ahead, also in `ml/features.py`. The vehicle's position on the plan is taken as `T − cur_dev_s`, then the stops up to the target are counted:

| Feature | Meaning |
| --- | --- |
| `seg_stops` | stops ahead, including the target |
| `seg_dist_m` | path length along straight lines between stops |
| `seg_max_gap_s` | longest planned leg |
| `seg_speed_kmh` | timetable speed over the path |

The live stream has no ready `cur_dev_s`, so it is estimated from GPS ([ml/matching.py](../ml/matching.py)): a stop counts as passed when the track first comes within the matching radius. These passes give three more features: `median_dev_s` (median deviation over the last five stops), `dev_age_s` (time since the last pass) and `overdue_s` (how long ago the next stop should have been passed).

Missing values are filled with the feature's median over the training rows.

[ml/route.py](../ml/route.py) produces no model features. It builds the route and the deviation chart for the vehicle card, and drops passes that are out of timetable order there.

## No leakage from the future

- Movement features use only packets from the closed window `[T − 5 min, T]`, and stop matching uses coordinates no later than `T`.
- Only the plan is read from the timetable. The schedule loader does not take actual arrivals (`time_fact_begin`).
- `cur_dev_s` in the dataset is computed from arrivals that happened no later than `T`.
- Medians for missing values, coefficients and trees are computed on the training part.
- `test` plays no part in choosing the model, features or settings.
- The probability table for the forecast is built on forecasts for vehicles the regression did not see in training.

Tests check this: [ml/test_features.py](../ml/test_features.py) (future packets do not change the features) and [ml/test_route.py](../ml/test_route.py).

## Model choice

The candidates are "always on schedule", carrying `cur_dev_s` forward, median linear regression and CatBoost with MAE loss (depth 4 or 6, 300 or 1000 trees). The trained models are tried with different feature sets.

The choice uses `train` only: five folds grouped by vehicle, so each vehicle's forecasts are checked by a model that has not seen its points. The winner is CatBoost with leg features, depth 4, 1000 trees. For the live stream the winner is the variant with deviation history and a 50 m matching radius.

## Results

![MAE on test by model: CatBoost with leg features has the lowest error, linear regression is slightly higher, the simple rules are much higher](img/mae.svg)

**Forecast on the recording** (724 `test` points):

| Group | Forecast | CV on `train`, s | MAE on `test`, s |
| --- | --- | ---: | ---: |
| Simple rules | Always on schedule (`0`) | | 102.06 |
| | Carry `cur_dev_s` forward | 93.17 | 98.94 |
| | Median delay of `train` | | 84.28 |
| Linear regression | without leg features | 74.22 | 78.01 |
| | with leg features | 62.50 | 60.17 |
| CatBoost | without leg features | 70.18 | 72.59 |
| | with leg features (**chosen**) | **57.08** | **56.94** |

**Live stream**, deviation estimated from GPS:

| Group | Forecast | CV on `train`, s | MAE on `test`, s |
| --- | --- | ---: | ---: |
| Simple rules | Carry the GPS deviation forward | | 108.29 |
| | Always on schedule (`0`) | | 102.06 |
| | Median delay of `train` | | 84.28 |
| Linear regression | deviation history | 74.07 | 78.09 |
| CatBoost | deviation history | 68.38 | 70.50 |
| | leg features | 58.32 | 57.35 |
| | history and leg (**chosen**) | **56.86** | **56.80** |

Most of the gain comes from the leg features. With them even linear regression (60.17 s) beats CatBoost without them (72.59 s). That is expected, since the generator itself sets delays through the timetable speed of each leg.

## Delay probability

There is no separate classifier. The delay forecast falls into one of five ranges, and the probability is the share of `train` points in that range delayed by more than 2 minutes. The table's input (forecast or current deviation) was chosen by Brier score in cross-validation, and the forecast won.

Brier score on `test`, lower is better. A constant probability equal to the event rate of `train` gives 0.199.

| Mode | Table by deviation | Table by forecast (**chosen**) |
| --- | ---: | ---: |
| Recording | 0.177 | **0.144** |
| Live stream | 0.187 | **0.144** |

How the probability compares with the outcome on `test` (forecast on the recording):

| Delay forecast, s | Probability | Points | Actually delayed |
| --- | ---: | ---: | ---: |
| ≤ 0 | 9% | 157 | 8% |
| 0 to 60 | 12% | 270 | 19% |
| 60 to 120 | 28% | 205 | 27% |
| 120 to 180 | 54% | 48 | 77% |
| > 180 | 99% | 44 | 100% |

In the 120 to 180 range the table understates the risk: it says 54% and 77% were delayed.

An alert fires when the forecast is over 120 s and the probability is 50% or more. On `test` that happens 92 times and 81 of those are confirmed (88%). There are 198 delayed points in total, so the alert caught 41% of them in advance.

### Why the alert catches less than half of the delays

88% and 41% answer different questions: can an alert be trusted, and how many of the delays did the dispatcher hear about in advance.

- The model is trained to reduce mean absolute error, so it predicts the "middle" outcome. A forecast above 120 s appears when a delay is already more likely than not, which gives few false alarms and many misses.
- In 98 of the 117 missed delays, the delay grew by more than 60 s after `T`. A random halt that has not started yet is not in the telemetry.

Lowering the forecast threshold catches more delays at the cost of false alarms. A delay still means more than 120 s.

| Alert if the forecast exceeds | Alerts | False | Confirmed | Delays caught |
| --- | ---: | ---: | ---: | ---: |
| 150 s | 61 | 0 | 100% | 31% |
| **120 s (current)** | 92 | 11 | 88% | 41% |
| 90 s | 170 | 56 | 67% | 58% |
| 60 s | 297 | 161 | 46% | 69% |
| 30 s | 430 | 266 | 38% | 83% |

The threshold here applies to the forecast alone: below 120 s the probability table gives less than 50%, so under the current probability condition such an alert would not fire.

The simple rule "already more than 120 s late" raises 191 alerts, 48% of them are confirmed and it catches 46% of the delays. The model with a 90 s threshold does better on both.

The table is computed on `test` for illustration. The threshold has to be chosen on `train`, otherwise the estimate comes out too optimistic. The right value depends on what costs more, an unnecessary check or a missed delay.

Other things to try, none of them tested:

- two levels: "keep an eye on it" from 60 to 90 s and an alert from 120 s;
- features about other vehicles on the path ahead, which may help with congestion but not with random halts;
- a separate model for the probability of a delay instead of the five-range table.

## Where the model goes wrong

![Forecast against actual delay on test: near zero the points sit on the diagonal, at large delays the forecast is well below the actual value](img/test-forecast.svg)

By actual delay:

| Delay, s | Points | Model MAE, s | Carry `cur_dev_s`, s | `train` median, s | Model signed error, s |
| --- | ---: | ---: | ---: | ---: | ---: |
| ≤ 0 | 170 | 30.1 | 97.4 | 87.7 | +28.4 |
| 0 to 60 | 180 | 25.2 | 65.9 | 24.2 | +5.4 |
| 60 to 120 | 176 | 28.6 | 76.1 | 31.6 | −17.7 |
| 120 to 300 | 154 | 104.5 | 134.7 | 143.6 | −93.7 |
| > 300 | 44 | 237.4 | 205.7 | 320.2 | −235.0 |

By how the delay changed after `T`:

| Change, s | Points | Model MAE, s | Carry `cur_dev_s`, s |
| --- | ---: | ---: | ---: |
| fell by more than 60 | 272 | 30.6 | 126.8 |
| within ±60 | 258 | 31.4 | 29.5 |
| grew by 60 to 180 | 139 | 82.4 | 109.0 |
| grew by more than 180 | 55 | 242.7 | 261.2 |

- The model misses a sharp rise in delay. When more than 3 minutes build up after `T`, it is hardly better than the simple rules: a random halt that has not started yet cannot be seen in past telemetry.
- On delays over 5 minutes, carrying the current deviation forward is closer than the model.
- When the delay barely changes, carrying `cur_dev_s` forward is as good as the model. The model's advantage comes mostly from cases where the delay shrinks.

## Limits

- The data is synthetic. On real data the model has to be retrained and checked again.
- `test` is a single day with the same routes and vehicles. Transfer to a new route has not been tested.
- Grouping folds by vehicle does not separate days: one day's congestion appears on both sides of a fold.
- Distances are measured along straight lines between stops.
- The alert rule and the pattern thresholds were tuned by hand.
- The "What if" screen shows how the model reacts to a different input, not what a dispatcher's action would do.

Other limits of the application: [DEMO.md](../DEMO.md#model-limits).

## Reproducing the figures

You need Python 3.12. From the project root:

```bash
python3 -m scripts.generate_data
```

```bash
python3 -m venv .venv && .venv/bin/python -m pip install -r requirements-train.txt
```

Training with the settings search, leaving the saved models untouched. Both regressions take a few minutes:

```bash
.venv/bin/python -m scripts.train_regression --model-out /tmp/regression.json
```

```bash
.venv/bin/python -m scripts.train_live --model-out /tmp/regression_live.json
```

```bash
.venv/bin/python -m scripts.train_probability --model-out /tmp/probability.json --live-model-out /tmp/probability_live.json
```

Charts and error tables for the model in `models/` (overwrites `docs/img/*.svg`):

```bash
.venv/bin/python -m scripts.ml_report
```
