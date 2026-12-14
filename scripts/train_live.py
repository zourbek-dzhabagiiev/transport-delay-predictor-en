"""Train the delay regression on deviations that are observable from GPS at time T."""

import argparse
from pathlib import Path
from statistics import mean, median

from ml import (
    DATASET, LIVE_MODEL_PATH, MAX_PASS_AGE_S, deviation_features, detect_passes, load_fixes,
    load_schedule, parse_timestamp_ns, segment_features,
)
from scripts.model_selection import (
    SEGMENT, absolute_errors, candidates, cross_validate, print_comparison, save_model,
)
from scripts.train_regression import load_labeled_rows


MOTION = ("horizon_s", "mean_speed_kmh", "idle_s", "gps_age_s")
BASE = ("cur_dev_s", *MOTION)
HISTORY = ("cur_dev_s", "median_dev_s", "dev_age_s", "overdue_s", *MOTION)
FEATURE_SETS = {
    "base": BASE,
    "history": HISTORY,
    "base+segment": (*BASE, *SEGMENT),
    "history+segment": (*HISTORY, *SEGMENT),
}
RADII_M = (30, 50)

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
            segment = segment_features(
                stops, features["cur_dev_s"], at_ns, parse_timestamp_ns(row["target_time_begin"])
            )
            rows.append(({**row, **features, **segment}, delay))
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-out", type=Path, default=LIVE_MODEL_PATH)
    args = parser.parse_args()

    train = {radius: live_rows("train", radius) for radius in RADII_M}
    fits = candidates(FEATURE_SETS)
    scores = {}
    for radius in RADII_M:
        for key, fit in fits.items():
            scores[radius, key] = cross_validate(train[radius], fit)
        print(f"train CV finished for radius={radius} m on {len(train[radius])} points", flush=True)
    radius, best = min(scores, key=scores.__getitem__)

    test = live_rows("test", radius)
    print(f"Selected by train CV: radius={radius} m, {', '.join(part for part in best if part)}")
    print(f"test points: {len(test)}")
    print_comparison(
        {key: scores[radius, key] for key in fits},
        {key: lambda fit=fit: fit(train[radius]) for key, fit in fits.items()},
        test, median(delay for _, delay in load_labeled_rows("train")),
    )
    model = fits[best](train[radius])
    last_dev_mae = mean(absolute_errors({"selected": "cur_dev_s"}, test))
    model["radius_m"] = radius
    model["offline_evaluation"] = {
        "split": "test",
        "sample_count": len(test),
        "mae_s": mean(absolute_errors(model, test)),
        "baseline_mae_s": last_dev_mae,
    }
    print(f"MAE (GPS deviation as forecast): {last_dev_mae:.2f} s")
    print(f"MAE (zero): {mean(absolute_errors({'selected': 'zero'}, test)):.2f} s")
    save_model(model, args.model_out)


if __name__ == "__main__":
    main()
