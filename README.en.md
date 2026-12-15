[Русская версия](README.md) · English

# Transport Delay Predictor

A dispatcher dashboard that shows which bus or tram will be late to a stop 10 to 15 minutes from now, while there is still time to do something about it. Each forecast comes with a probability of delay, a plain-language reason ("standing still", "moving slowly", "falling further behind") and the stretch of route where the problem is.

It is built for dispatchers at a city transit operator: someone who watches dozens of vehicles at once and needs to see a growing delay early.

This is a learning project, and I built all of it myself: the design, frontend, backend, model and Docker packaging. The full data path works end to end: tracker packets come in, get matched to the timetable, produce a forecast, and reach the API, the map and the alerts.

**Stack:** Python, CatBoost, React 19, TypeScript, Vite, MapLibre, Docker, nginx, GitHub Actions.

The data in this repository is synthetic. Routes, stops and tracks are invented by a generator ([docs/demo-data.md](docs/demo-data.md), in Russian), and there is no real transit data here. The "Data" section below explains why.

![Route network map: vehicles coloured by risk, routes drawn through their scheduled stops, and a list of vehicles sorted by risk](docs/img/map.png)

<table>
<tr>
<td width="50%"><img src="docs/img/incident-card.png" alt="Vehicle 7001 card: forecast +4 min 34 s, 96% probability, route and a deviation chart"><br><sub>Vehicle card: forecast, probability, reason and deviation chart</sub></td>
<td width="50%"><img src="docs/img/alerts.png" alt="Alert log with risk levels and patterns"><br><sub>Alert log with filters and CSV export</sub></td>
</tr>
<tr>
<td colspan="2"><img src="docs/img/scenarios.png" alt="What-if screen: the model recomputes the forecast for a different deviation"><br><sub>"What if": the model recomputes the forecast for a different deviation, speed or stop time</sub></td>
</tr>
</table>

The interface is in Russian.

## What I built

- **Design.** A design system in Figma: palette, typefaces, grid, components and four screens (map, vehicle card, alert history, degraded state). Risk colours are checked for WCAG contrast, and every risk level has an icon as well as a colour. The system is described in [frontend/DESIGN.md](frontend/DESIGN.md) (Russian).
- **Frontend** ([frontend/](frontend/)). React 19, TypeScript, Vite and a MapLibre GL map. Five screens: map, vehicle list, vehicle card, alert log and "What if". "No connection", "no GPS" and "model unavailable" are shown explicitly. Tested with Vitest, plus security checks (CSP, no `innerHTML`).
- **Backend** ([backend/](backend/)). Pure Python, standard library only. A TCP receiver for the binary NDTP tracker protocol (frame parsing, checksums, protection against malformed packets and packets from the future), time-accurate replay of recorded tracks, an HTTP API (`/snapshot`, `/status`, `/alerts`, `/what-if`), the alert rule and the explanation behind each alert.
- **ML** ([ml/](ml/), [scripts/](scripts/)). Features from telemetry (speed, idle time, GPS freshness, distance to the stop), GPS-to-stop matching, CatBoost against linear regression with model choice by cross-validation grouped by vehicle, delay probability, and the what-if recomputation. The model runs in plain Python from JSON, so CatBoost is not needed to run the project.
- **Infrastructure.** One-command start with Docker Compose, nginx, an OpenAPI description, CI on GitHub Actions (Python 3.10 and 3.12, type checks, linter, tests and the frontend build), and a synthetic data generator.

The project is about 2,700 lines of Python, 1,800 lines of TypeScript and 1,200 lines of tests: 57 Python tests and 22 frontend tests.

## Run it with one command

You need Git and Docker with Compose. No Python or Node.js on your machine.

```bash
git clone https://github.com/zourbek-dzhabagiiev/transport-delay-predictor.git
cd transport-delay-predictor
docker compose up --build
```

The map opens at [127.0.0.1:8080](http://127.0.0.1:8080/), the API is on `127.0.0.1:8000` and the NDTP receiver on `127.0.0.1:9201`. The first build pulls base images and npm packages and takes a few minutes. The `api` image generates the synthetic data itself.

## Try the two scenarios

**Historical.** On the map, choose the "History" source and the `07:30:00` slice. Open vehicle **7001**: forecast about +23 s, no alert. Press "Next slice" twice. At `07:40:00` the forecast is about +2 min 39 s with 52% probability, and an alert appears. This outcome is built into the synthetic data: vehicle 7001 stops for 4.5 minutes around 07:36.

**Live.** Switch the source to "Emulator" and send the recorded track of the same vehicle as NDTP 6.2 frames:

```bash
docker compose exec api python -m scripts.replay_ndtp --delay-s 0.02
```

Vehicle 7001 appears on the map with a notification about the new alert. Its card shows the target stop "Rechnoy Spusk", a forecast of about +3 min 57 s, and six active alerts in the log. The mode is called "Emulator" because the receiver takes the stream exactly as it would from a tracker emulator. In this repository the `replay_ndtp` script plays the stream.

A step-by-step description of both scenarios, running without Docker and the check commands are in [DEMO.md](DEMO.md) (Russian).

## Data: what is real and what is not

The project was built for a hackathon-style task on a closed dataset of city transit telemetry. That dataset has no licence for publication, so neither it nor the models trained on it are in this repository.

So that anyone can run and check the whole pipeline, I wrote a generator that produces data in the same formats and trained the models on that instead. Everything you see here runs on synthetic data.

On the closed dataset, the mean absolute error was about 66 s, against 93 s for the naive rule "the delay stays what it is now". The live stream gave about 73 s. You cannot reproduce these numbers from this repository. I can only show them live.

The synthetic numbers (below) say nothing about quality on real data. The generator decides how features relate to delay, so the figure only shows that the pipeline is consistent: data, training, forecast and API fit together.

## FAQ

**Where is the version on real data?** See the section above. The real dataset and its models stay private.

**Is an MAE of 56.7 s on synthetic data good?** It tells you nothing about real-world quality. It only proves the pipeline works.

**Can I see it without installing Docker?** There is no hosted version because it needs a running backend. The project starts with one command, and I can demo it live on a call.

**What would you do next with a real customer?** Train on their data and test on other days and routes, keep state in a database, measure the false-alert rate and tune thresholds, and add authentication. The current limits are listed below.

## How it is built

```mermaid
flowchart LR
    data[("synthetic<br>telemetry and timetable")] --> api
    device["tracker / replay_ndtp"] -- "NDTP, TCP 9201" --> api
    subgraph api["api: Python, standard library"]
        direction TB
        ndtp["NDTP receiver"] --> live["timetable matching<br>and live state"]
        ml["ml/: features, inference,<br>explanation, what-if"]
    end
    api -- "HTTP /api/v1" --> web["web: nginx + React"]
```

- **Backend** ([backend/](backend/)): NDTP receiver, replay of recorded tracks, HTTP API.
- **ML module** ([ml/](ml/)) does not depend on the backend: movement and segment features, GPS-to-stop matching, inference, alert patterns, what-if recomputation.
- **Models** ([models/](models/)) are stored as JSON. Probability comes from a table over five forecast ranges.
- **Frontend** ([frontend/](frontend/)): React, TypeScript, MapLibre, Vitest tests.

More detail: [docs/architecture.md](docs/architecture.md), the API: [docs/openapi.yaml](docs/openapi.yaml), data format: [docs/demo-data.md](docs/demo-data.md), NDTP receiver and scripts: [scripts/README.md](scripts/README.md). The prose docs are in Russian.

## The task

At time `T`, given telemetry packets with `event_time ≤ T` and the planned timetable, estimate the vehicle's delay at its next stop in the window `(T+10 min, T+15 min]`. The metric is mean absolute error (MAE) in seconds. Using data from the future is not allowed, and a test checks that. A dispatcher needs to see a growing delay and its cause early, so the forecast also carries the probability of a delay over 2 minutes, patterns and the problem segment.

## Quality and limits

On the synthetic `test` split (724 points) the chosen model gets an MAE of 56.7 s. A constant at the median delay gets 84.3 s, and carrying the current deviation forward gets 99.0 s. The live model, using a deviation estimated from GPS, gets 57.1 s. These numbers check that the pipeline works. They do not describe quality on real data.

Other limits:

- Stream state and the alert log live in memory and disappear when the API restarts.
- The alert rule (forecast over 2 minutes and probability of 50% or more) and the pattern thresholds were tuned by hand. The false-alert rate has not been measured.
- The map background is OpenStreetMap and will not load offline.
- The API has no authentication. Ports are published on `127.0.0.1` only.
- On the "What if" screen the forecast may not change, or may move in an unexpected direction. The model learned to predict delay, not to measure the effect of actions. The effect of a spare vehicle, a new interval or a detour is not estimated, because the model has no inputs for them.

The full list of limits is in [DEMO.md](DEMO.md#границы-модели) (Russian).

## Glossary

| Term | Meaning |
| --- | --- |
| Vehicle | a bus or tram (Russian: ТС, "транспортное средство") |
| Telemetry | packets from the tracker on the vehicle: time, coordinates, speed, a GPS-validity flag |
| Deviation | how many seconds the vehicle is late (positive) or ahead (negative) against the timetable |
| Target stop | the next stop the vehicle will reach in the window `(T+10 min, T+15 min]` |
| NDTP | the binary protocol trackers use to send telemetry over TCP |
| MAE | mean absolute error of the forecast, in seconds |
| Alert | a notification: forecast over 2 minutes and probability of delay of 50% or more |

## Checks

```bash
python3 -m scripts.generate_data
python3 -B -m unittest backend.test_{alerts,api,explain,history,live,matching,ndtp,whatif} ml.test_{boundary,features,models,route}
python3 -m scripts.generate_submission && python3 -m scripts.generate_submission --check
npm --prefix frontend ci && npm --prefix frontend run typecheck && npm --prefix frontend run lint && npm --prefix frontend test && npm --prefix frontend run build
```

[CI](.github/workflows/ci.yml) runs the same steps. You need Python 3.10+ and Node.js 22+.

## License

[MIT](LICENSE).
