"""Estimate the probability of a target delay above 120 seconds."""

import argparse
from bisect import bisect_left
import csv
import json
from pathlib import Path
from statistics import mean
from tempfile import TemporaryDirectory

from scripts.build_features import DATASET, POINT_FILES


MODEL_PATH = DATASET.parent / "models" / "delay_probability.json"
DELAY_THRESHOLD_S = 120
BIN_UPPER_BOUNDS_S = (0, 60, 120, 180)


def load_outcomes(split: str) -> list[tuple[float, bool]]:
    with (DATASET / POINT_FILES[split]).open(encoding="utf-8", newline="") as source:
        return [
            (float(row["cur_dev_s"]), float(row["target_delay_s"]) > DELAY_THRESHOLD_S)
            for row in csv.DictReader(source)
        ]


def fit_probability(outcomes: list[tuple[float, bool]], baseline: float) -> dict:
    bins = [[] for _ in range(len(BIN_UPPER_BOUNDS_S) + 1)]
    for cur_dev_s, delayed in outcomes:
        bins[bisect_left(BIN_UPPER_BOUNDS_S, cur_dev_s)].append(delayed)
    return {
        "delay_threshold_s": DELAY_THRESHOLD_S,
        "cur_dev_upper_bounds_s": BIN_UPPER_BOUNDS_S,
        "probabilities": [mean(bin_outcomes) if bin_outcomes else baseline for bin_outcomes in bins],
    }


def predict_probability(cur_dev_s: float, model: dict) -> float:
    index = bisect_left(model["cur_dev_upper_bounds_s"], cur_dev_s)
    return model["probabilities"][index]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-out", type=Path, default=MODEL_PATH)
    args = parser.parse_args()

    train = load_outcomes("train")
    baseline = mean(delayed for _, delayed in train)
    model = fit_probability(train, baseline)

    test = load_outcomes("test")
    baseline_brier = mean((baseline - delayed) ** 2 for _, delayed in test)
    model_brier = mean(
        (predict_probability(cur_dev_s, model) - delayed) ** 2
        for cur_dev_s, delayed in test
    )
    print(f"Train samples: {len(train)}; event rate: {baseline:.2%}")
    print(f"Test samples: {len(test)}; event rate: {mean(delayed for _, delayed in test):.2%}")
    print(f"Brier (train event rate): {baseline_brier:.5f}")
    print(f"Brier (current deviation bins): {model_brier:.5f}")

    args.model_out.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.model_out.parent) as directory:
        staged = Path(directory) / args.model_out.name
        staged.write_text(json.dumps(model, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        staged.replace(args.model_out)
    print(f"Model saved to {args.model_out}")


if __name__ == "__main__":
    main()
