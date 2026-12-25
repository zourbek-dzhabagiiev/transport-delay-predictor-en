# Done and next

The project went from scoring a simple rule on labeled points to an alert on the map from a live stream. Below are the stages in order and the ideas I have not got to.

## Done

| Stage | Result |
| --- | --- |
| Offline forecast | Baseline and MAE on labeled points, movement features over a telemetry window, delay regression, CSV format check (`scripts/`) |
| Dashboard on history | Time-based replay of the recording, delay forecast and probability through the API, map and incident card, alerts, degradation and recovery |
| Live telemetry | NDTP 6.2 intake over TCP, packet-to-timetable matching by GPS, live model, alert explanation with patterns and a problem segment |
| Reliability and ML | Protection against bad packets, a separate `ml/` module, model choice by cross-validation, route and deviation chart on the map |
| Packaging | One-command start in Docker, OpenAPI, architecture description, "what if" by rerunning the model |
| Own data | Synthetic telemetry and timetable generator (`scripts/generate_data.py`); the saved models are trained on it, and the tests and demo run on it |

Details: [DEMO.md](DEMO.md), [docs/architecture.md](docs/architecture.md).

## Ideas for later

- **Geometry on the map.** Compare snapping GPS to segments with straight lines between stops on one trip.
- **Local basemap.** The map now takes OpenStreetMap tiles and will not load offline. Plan: [frontend/docs/basemap-plan.md](frontend/docs/basemap-plan.md).
- **Online demo.** Open the project from a link without installing anything.
- **Testing on another day and other routes.** Training and evaluation now use synthetic data with a shared timetable.
