# Architecture and ML pipeline

## Components

```mermaid
flowchart LR
    csv[("demo-data/<br>synthetic telemetry and timetable")] --> history
    device["NDTP device or emulator<br>(scripts.replay_ndtp)"] -- "TCP 9201" --> ndtp
    subgraph api["api container: Python, standard library"]
        ndtp["backend/ndtp.py<br>packet intake"] --> live["backend/live.py<br>stream"]
        history["backend/history.py, forecast.py<br>recording"]
        history --> http["backend/api.py<br>HTTP 8000"]
        live --> http
        ml["ml/<br>features, matching,<br>inference, explanation"]
        history --> ml
        live --> ml
        models[("models/*.json")] --> ml
    end
    subgraph web["web container: nginx"]
        static["frontend/ build"]
    end
    browser["browser"] -- "8080" --> web
    web -- "/api/v1" --> http
```

- `ml/` does not import `backend/`; the backend and the training scripts use it through `from ml import ...`. `ml/test_boundary.py` checks this.
- `scripts/generate_data.py` creates the data while the `api` image is built. The `DATASET_DIR` variable points to another directory in the same format. Running needs `validate/traffic.csv`, `validate/schedule_plan.csv` and `validate/points.csv`.
- The models are copied into the image from `models/`. After retraining, rebuild the image.
- There is no database. Stream state and the live alert log are kept in the memory of `api`.
- Ports are published on `127.0.0.1` only. The API has no authentication.

The API methods are described in [openapi.yaml](openapi.yaml).

The "Scenarios" screen calls `/api/v1/what-if`: `ml/whatif.py` replaces the deviation, speed or idle time in the feature row and computes the forecast with the same model. It is a model estimate and does not measure the effect of dispatcher actions. The assumptions are listed in the [API contract](../frontend/docs/api-contract.md#what-if-t24).

## ML pipeline

**Task.** At time `T`, predict the vehicle's delay at a scheduled stop in the window `(T+10 min, T+15 min]`. The metric is MAE. Only packets with `event_time ≤ T` and the planned timetable are used.

**Two sources of deviation.** In the recording, the current deviation `cur_dev_s` is given in the dataset. The stream does not have it, so `ml/matching.py` estimates it from GPS by marking the scheduled stops passed within a 50 m radius. Each case has its own trained model.

| Step | Where | What it does |
| --- | --- | --- |
| Movement features | `ml/features.py` | average speed, idle time and GPS freshness over 5 minutes |
| Leg features | `ml/features.py` | stops, length, longest leg and timetable speed to the target |
| Deviation features | `ml/matching.py` | stream only: deviation, its median, its age and the overdue time from GPS |
| Selection and training | `scripts/train_regression.py`, `scripts/train_live.py` | linear regression against CatBoost, chosen by cross-validation on `train` grouped by vehicle |
| Probability | `scripts/train_probability.py` | probability of a delay over 120 s from a table over five forecast ranges |
| Inference | `ml/inference.py`, `ml/models.py` | the model is stored as JSON; CatBoost is not needed to compute it |
| Explanation | `ml/explain.py` | patterns, problem segment and input contributions for an alert |
| What if | `ml/whatif.py` | recalculates the forecast for a changed deviation, speed and idle time |

The chosen model is CatBoost with leg features: on the synthetic `test` split it gets an MAE of 56.94 s on the recording (carrying `cur_dev_s` forward gives 98.94 s) and 56.8 s on the stream (the best simple rule gives 84.28 s). The comparison tables and the model limits are in [DEMO.md](../DEMO.md#how-quality-was-measured).

CatBoost and numpy are needed only for retraining (`requirements-train.txt`) and are not part of the image.
