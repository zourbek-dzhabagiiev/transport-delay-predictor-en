"""Train the delay regression on deviations that are observable from GPS at time T."""

import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path
from statistics import mean

from backend.matching import MAX_PASS_AGE_S, Fix, deviation_features, detect_passes, load_schedule
from scripts.build_features import DATASET, parse_timestamp_ns
from scripts.train_regression import fit_regression, load_labeled_rows, predict_delay


MODEL_PATH = DATASET.parent / "models" / "delay_regression_live.json"
MOTION = ("horizon_s", "mean_speed_kmh", "idle_s", "gps_age_s")
FEATURE_SETS = {
    "base": ("cur_dev_s", *MOTION),
    "history": ("cur_dev_s", "median_dev_s", "dev_age_s", "overdue_s", *MOTION),
}
RADII_M = (30, 50)
FOLDS = 5


def load_fixes(split: str, dataset_dir: Path = DATASET) -> dict[str, list[Fix]]:
    fixes = defaultdict(list)
    with (dataset_dir / split / "traffic.csv").open(encoding="utf-8", newline="") as source:
        for row in csv.DictReader(source):
            if row["location_valid"] == "True" and row["lat"] and row["lon"]:
                fixes[row["tr_id"]].append(
                    Fix(parse_timestamp_ns(row["event_time"]), float(row["lat"]), float(row["lon"]))
                )
    for entries in fixes.values():
        entries.sort()
    return fixes


def live_rows(split: str, radius_m: float) -> list[tuple[dict, float]]:
    """Replace the dataset's cur_dev_s with the GPS estimate; skip points without one."""
    schedule = load_schedule(DATASET / split / "schedule.csv")
    fixes = load_fixes(split)
    rows = []
    for row, delay in load_labeled_rows(split):
        at_ns = parse_timestamp_ns(row["T"])
        stops = schedule.get(row["tr_id"], ())
        passes = detect_passes(stops, fixes.get(row["tr_id"], []), at_ns, radius_m)
        features = deviation_features(stops, passes, at_ns)
        if features is not None and features["dev_age_s"] <= MAX_PASS_AGE_S:
            rows.append(({**row, **features}, delay))
    return rows


def fit(rows: list, names: tuple) -> dict:
    return {"selected": "median_regression", "regression": fit_regression(rows, names)}


def cross_validate(rows: list, names: tuple) -> float:
    vehicles = sorted({row["tr_id"] for row, _ in rows})
    fold_of = {tr_id: index % FOLDS for index, tr_id in enumerate(vehicles)}
    errors = []
    for fold in range(FOLDS):
        model = fit([item for item in rows if fold_of[item[0]["tr_id"]] != fold], names)
        errors += [
            abs(predict_delay(row, model) - delay)
            for row, delay in rows if fold_of[row["tr_id"]] == fold
        ]
    return mean(errors)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-out", type=Path, default=MODEL_PATH)
    args = parser.parse_args()

    train = {radius: live_rows("train", radius) for radius in RADII_M}
    scores = {}
    for radius in RADII_M:
        for set_name, names in FEATURE_SETS.items():
            scores[radius, set_name] = cross_validate(train[radius], names)
            print(f"train CV radius={radius} m, features={set_name}: "
                  f"MAE {scores[radius, set_name]:.2f} s on {len(train[radius])} points")
    radius, set_name = min(scores, key=scores.__getitem__)

    model = fit(train[radius], FEATURE_SETS[set_name])
    test = live_rows("test", radius)
    mae = mean(abs(predict_delay(row, model) - delay) for row, delay in test)
    zero_mae = mean(abs(delay) for _, delay in test)
    last_dev_mae = mean(abs(row["cur_dev_s"] - delay) for row, delay in test)
    model["radius_m"] = radius
    model["offline_evaluation"] = {
        "split": "test",
        "sample_count": len(test),
        "mae_s": mae,
        "baseline_mae_s": last_dev_mae,
    }

    print(f"Selected: radius={radius} m, features={set_name}")
    print(f"test points: {len(test)}")
    print(f"MAE (live model): {mae:.2f} s")
    print(f"MAE (GPS deviation as forecast): {last_dev_mae:.2f} s")
    print(f"MAE (zero): {zero_mae:.2f} s")
    args.model_out.write_text(json.dumps(model, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(f"Model saved to {args.model_out}")


if __name__ == "__main__":
    main()
