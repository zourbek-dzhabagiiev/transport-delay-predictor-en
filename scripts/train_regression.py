"""Choose the delay predictor by cross-validation on train and report it on test."""

import argparse
import csv
from pathlib import Path
from statistics import mean, median

from ml import DATASET, MODEL_PATH, POINT_FILES, iter_model_rows, predict_delay
from scripts.model_selection import (
    SEGMENT, absolute_errors, candidates, cross_validate, print_comparison, save_model,
)


FEATURES = ("cur_dev_s", "horizon_s", "mean_speed_kmh", "idle_s", "gps_age_s")
FEATURE_SETS = {"base": FEATURES, "base+segment": (*FEATURES, *SEGMENT)}


def load_labeled_rows(split: str) -> list[tuple[dict, float]]:
    with (DATASET / POINT_FILES[split]).open(encoding="utf-8", newline="") as source:
        delays = {row["sample_id"]: float(row["target_delay_s"]) for row in csv.DictReader(source)}
    return [(row, delays[row["sample_id"]]) for row in iter_model_rows(split)]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-out", type=Path, default=MODEL_PATH)
    args = parser.parse_args()

    train = load_labeled_rows("train")
    fits = {(name,): lambda rows, name=name: {"selected": name} for name in ("zero", "cur_dev_s")}
    fits.update(candidates(FEATURE_SETS))
    scores = {key: cross_validate(train, fit) for key, fit in fits.items()}
    best = min(scores, key=scores.__getitem__)

    test = load_labeled_rows("test")
    print(f"Train samples: {len(train)}; test samples: {len(test)}")
    print_comparison(
        scores, {key: lambda fit=fit: fit(train) for key, fit in fits.items()}, test,
        median(delay for _, delay in train),
    )
    model = fits[best](train)
    errors = absolute_errors(model, test)
    model["offline_evaluation"] = {
        "split": "test",
        "sample_count": len(test),
        "mae_s": mean(errors),
        "baseline_mae_s": mean(absolute_errors({"selected": "cur_dev_s"}, test)),
    }
    print(f"Selected by train CV: {', '.join(part for part in best if part)}")
    signed = [predict_delay(row, model) - delay for row, delay in test]
    print(f"Mean signed error (prediction - actual): {mean(signed):+.2f} s")
    late = [error for error, (_, delay) in zip(errors, test) if delay > 120]
    print(f"MAE on {len(late)} points delayed over 120 s: {mean(late):.2f} s")
    save_model(model, args.model_out)


if __name__ == "__main__":
    main()
