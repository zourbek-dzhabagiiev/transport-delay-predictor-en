"""Turn a built frontend into a static demo: saved backend answers for every replay step and pages."""

import argparse
import json
from pathlib import Path

from backend.api import HistoryAPI
from backend.forecast import HistoryForecasts
from backend.history import HistorySource
from ml import MODEL_PATH, PROBABILITY_MODEL_PATH


def write_json(path: Path, payload: dict) -> None:
    text = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    path.write_text(text, encoding="utf-8")


def export_demo(output: Path, model_path: Path = MODEL_PATH,
                probability_model_path: Path = PROBABILITY_MODEL_PATH) -> int:
    """Write index.json and one file per replay step, return the number of steps."""
    forecasts = HistoryForecasts(model_path=model_path, probability_model_path=probability_model_path)
    if not forecasts.available:
        raise ValueError("The forecast model is unavailable, the demo would have no forecasts")
    api = HistoryAPI(HistorySource(), forecasts)
    output.mkdir(parents=True, exist_ok=True)
    times = []
    at_ns = forecasts.first_point_ns
    while at_ns is not None:
        snapshot = api.snapshot(at_ns)
        times.append(snapshot["snapshotT"])
        name = "".join(filter(str.isdigit, snapshot["snapshotT"]))
        write_json(output / f"{name}.json",
                   {"snapshot": snapshot, "status": api.status(at_ns), "alerts": api.alerts(at_ns)})
        at_ns = forecasts.next_point_ns(at_ns)
    write_json(output / "index.json", {"frames": times})
    return len(times)


def export_site(site: Path) -> int:
    """Add the data and the pages to a built frontend, return the number of replay steps."""
    app = (site / "index.html").read_text(encoding="utf-8")
    steps = export_demo(site / "demo-data")
    first = json.loads((site / "demo-data" / "index.json").read_text(encoding="utf-8"))["frames"][0]
    frame = json.loads((site / "demo-data" / f"{''.join(filter(str.isdigit, first))}.json").read_text(encoding="utf-8"))
    # A static host knows nothing about the application routes: a copy answers 200, 404.html catches the rest.
    routes = ["alerts", "transport", "scenarios",
              *(f"incident/{vehicle['trId']}" for vehicle in frame["snapshot"]["vehicles"])]
    for route in routes:
        (site / route).mkdir(parents=True, exist_ok=True)
        (site / route / "index.html").write_text(app, encoding="utf-8")
    (site / "404.html").write_text(app, encoding="utf-8")
    return steps


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, required=True, help="folder with the built frontend")
    args = parser.parse_args()
    try:
        count = export_site(args.site)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Error: {error}\n")
    print(f"{args.site}: {count} replay steps")


if __name__ == "__main__":
    main()
