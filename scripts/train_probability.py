"""Estimate the probability of a target delay above 120 seconds, offline and live."""

import argparse
import json
from bisect import bisect_left
from pathlib import Path
from statistics import mean

from ml import (
    DELAY_THRESHOLD_S, LIVE_MODEL_PATH, LIVE_PROBABILITY_MODEL_PATH, MODEL_PATH,
    PROBABILITY_MODEL_PATH, predict_delay, predict_probability,
)
from scripts.model_selection import refit, save_model, vehicle_folds
from scripts.train_live import live_rows
from scripts.train_regression import load_labeled_rows


BIN_UPPER_BOUNDS_S = (0, 60, 120, 180)


def fit_probability(input_name: str, outcomes: list[tuple[float, bool]]) -> dict:
    baseline = mean(delayed for _, delayed in outcomes)
    bins = [[] for _ in range(len(BIN_UPPER_BOUNDS_S) + 1)]
    for value, delayed in outcomes:
        bins[bisect_left(BIN_UPPER_BOUNDS_S, value)].append(delayed)
    return {
        "delay_threshold_s": DELAY_THRESHOLD_S,
        "input": input_name,
        "upper_bounds_s": BIN_UPPER_BOUNDS_S,
        "probabilities": [mean(bin_outcomes) if bin_outcomes else baseline for bin_outcomes in bins],
    }


def brier(table: dict, outcomes: list[tuple[float, bool]]) -> list[float]:
    return [(predict_probability(value, table) - delayed) ** 2 for value, delayed in outcomes]


def outcomes(rows: list, value) -> list[tuple[float, bool]]:
    return [(value(row), delay > DELAY_THRESHOLD_S) for row, delay in rows]


def deviation(row: dict) -> float:
    return float(row["cur_dev_s"])


def choose_table(train: list, test: list, delay_model: dict) -> dict:
    """Pick the table input by the Brier score in cross-validation on train, split by vehicle."""
    fit = refit(delay_model)
    scores = {"cur_dev_s": [], "forecast_s": []}
    forecasts = []
    folds = vehicle_folds(train)
    # The forecast table is fitted on forecasts for vehicles the delay model has not seen.
    for fit_rows, held_out in folds:
        model = fit(fit_rows)
        forecasts.append([(predict_delay(row, model), delay > DELAY_THRESHOLD_S)
                          for row, delay in held_out])
    for index, (fit_rows, held_out) in enumerate(folds):
        table = fit_probability("cur_dev_s", outcomes(fit_rows, deviation))
        scores["cur_dev_s"] += brier(table, outcomes(held_out, deviation))
        others = [item for fold, items in enumerate(forecasts) if fold != index for item in items]
        scores["forecast_s"] += brier(fit_probability("forecast_s", others), forecasts[index])

    tables = {
        "cur_dev_s": fit_probability("cur_dev_s", outcomes(train, deviation)),
        "forecast_s": fit_probability("forecast_s", [item for items in forecasts for item in items]),
    }
    test_inputs = {
        "cur_dev_s": outcomes(test, deviation),
        "forecast_s": outcomes(test, lambda row: predict_delay(row, delay_model)),
    }
    rate = mean(delayed for _, delayed in outcomes(train, deviation))
    print(f"  {len(test)} test points; Brier of the train event rate: "
          f"{mean((rate - delayed) ** 2 for _, delayed in test_inputs['cur_dev_s']):.5f}")
    for name, table in tables.items():
        print(f"  table by {name}: train CV Brier {mean(scores[name]):.5f}, "
              f"test Brier {mean(brier(table, test_inputs[name])):.5f}")
    selected = min(scores, key=lambda name: mean(scores[name]))
    print(f"  selected by train CV: {selected}")
    return tables[selected]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-out", type=Path, default=PROBABILITY_MODEL_PATH)
    parser.add_argument("--live-model-out", type=Path, default=LIVE_PROBABILITY_MODEL_PATH)
    parser.add_argument("--model-path", type=Path, default=MODEL_PATH,
                        help="delay model the offline table belongs to")
    parser.add_argument("--live-model-path", type=Path, default=LIVE_MODEL_PATH,
                        help="live delay model the live table belongs to")
    args = parser.parse_args()

    model = json.loads(args.model_path.read_text(encoding="utf-8"))
    print("History, dataset cur_dev_s:")
    save_model(choose_table(load_labeled_rows("train"), load_labeled_rows("test"), model), args.model_out)

    model = json.loads(args.live_model_path.read_text(encoding="utf-8"))
    print("Live, GPS deviation as cur_dev_s:")
    radius_m = model["radius_m"]
    save_model(choose_table(live_rows("train", radius_m), live_rows("test", radius_m), model),
               args.live_model_out)


if __name__ == "__main__":
    main()
