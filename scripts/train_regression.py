"""Train a median delay regression, compare baselines, and save the selected predictor."""

import argparse
import csv
import json
from math import isfinite
from pathlib import Path
from statistics import mean, median
from tempfile import TemporaryDirectory

from scripts.build_features import DATASET, POINT_FILES, iter_feature_rows


MODEL_PATH = DATASET.parent / "models" / "delay_regression.json"
FEATURES = ("cur_dev_s", "horizon_s", "mean_speed_kmh", "idle_s", "gps_age_s")
CANDIDATES = ("zero", "cur_dev_s", "median_regression")


def load_labeled_rows(split: str) -> list[tuple[dict, float]]:
    with (DATASET / POINT_FILES[split]).open(encoding="utf-8", newline="") as source:
        delays = {row["sample_id"]: float(row["target_delay_s"]) for row in csv.DictReader(source)}
    return [(row, delays[row["sample_id"]]) for row in iter_feature_rows(split)]


def feature_value(row: dict, name: str, fill_values: dict) -> float:
    value = row[name]
    return fill_values[name] if value is None else float(value)


def fit_regression(labeled_rows: list[tuple[dict, float]], features: tuple = FEATURES) -> dict:
    from sklearn.linear_model import QuantileRegressor

    fill_values = {}
    for name in features:
        observed = [float(row[name]) for row, _ in labeled_rows if row[name] is not None]
        fill_values[name] = median(observed)

    inputs = [[feature_value(row, name, fill_values) for name in features] for row, _ in labeled_rows]
    targets = [delay for _, delay in labeled_rows]
    regression = QuantileRegressor(quantile=0.5, alpha=0, solver="highs")
    regression.fit(inputs, targets)
    return {
        "intercept": float(regression.intercept_),
        "coefficients": dict(zip(features, regression.coef_.tolist())),
        "fill_values": fill_values,
    }


def predict_delay(row: dict, model: dict) -> float:
    """Predict a signed delay in seconds from a feature row and a saved model."""
    selected = model["selected"]
    if selected == "zero":
        return 0.0
    if selected == "cur_dev_s":
        return float(row["cur_dev_s"])
    if selected != "median_regression":
        raise ValueError(f"Unknown predictor: {selected}")
    regression = model["regression"]
    return regression["intercept"] + sum(
        coefficient * feature_value(row, name, regression["fill_values"])
        for name, coefficient in regression["coefficients"].items()
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-out", type=Path, default=MODEL_PATH)
    args = parser.parse_args()

    train_rows = load_labeled_rows("train")
    regression = fit_regression(train_rows)
    test_rows = load_labeled_rows("test")
    predictions = {}
    for name in CANDIDATES:
        candidate = {"selected": name, "regression": regression}
        predictions[name] = [predict_delay(row, candidate) for row, _ in test_rows]
    errors = {
        name: [prediction - actual for prediction, (_, actual) in zip(values, test_rows)]
        for name, values in predictions.items()
    }
    if not all(isfinite(error) for values in errors.values() for error in values):
        raise ValueError("Non-finite error in test predictions")
    mae = {name: mean(map(abs, values)) for name, values in errors.items()}
    selected = min(mae, key=mae.__getitem__)
    model = {
        "selected": selected,
        "regression": regression,
        "offline_evaluation": {
            "split": "test",
            "sample_count": len(test_rows),
            "mae_s": mae[selected],
            "baseline_mae_s": mae["cur_dev_s"],
        },
    }

    print(f"Train samples: {len(train_rows)}")
    print(f"Test samples: {len(test_rows)}")
    for name, value in mae.items():
        print(f"MAE ({name}): {value:.2f} s")
    print(f"Selected: {selected}")
    print(f"Mean signed error (prediction - actual): {mean(errors[selected]):+.2f} s")
    print("Largest absolute errors of the selected predictor:")
    worst = sorted(range(len(test_rows)), key=lambda index: abs(errors[selected][index]), reverse=True)
    for index in worst[:5]:
        row, actual = test_rows[index]
        print(
            f"  {row['sample_id']}: cur_dev={float(row['cur_dev_s']):+.2f} s, "
            f"actual={actual:+.2f} s, prediction={predictions[selected][index]:+.2f} s, "
            f"error={errors[selected][index]:+.2f} s"
        )

    args.model_out.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.model_out.parent) as directory:
        staged = Path(directory) / args.model_out.name
        staged.write_text(json.dumps(model, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        staged.replace(args.model_out)
    print(f"Model saved to {args.model_out}")


if __name__ == "__main__":
    main()
