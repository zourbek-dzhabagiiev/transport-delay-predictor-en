"""Apply the saved models and the alert rule."""

from bisect import bisect_left
from pathlib import Path
from typing import Optional


MODELS = Path(__file__).resolve().parents[1] / "models"
MODEL_PATH = MODELS / "delay_regression.json"
LIVE_MODEL_PATH = MODELS / "delay_regression_live.json"
PROBABILITY_MODEL_PATH = MODELS / "delay_probability.json"
DELAY_THRESHOLD_S = 120
MIN_ALERT_PROBABILITY = 0.5


def feature_value(row: dict, name: str, fill_values: dict) -> float:
    value = row[name]
    return fill_values[name] if value is None else float(value)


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


def predict_probability(cur_dev_s: float, model: dict) -> float:
    index = bisect_left(model["cur_dev_upper_bounds_s"], cur_dev_s)
    return model["probabilities"][index]


def is_alert(delay: Optional[float], probability: Optional[float]) -> bool:
    return (delay is not None and probability is not None
            and delay > DELAY_THRESHOLD_S and probability >= MIN_ALERT_PROBABILITY)
