"""Apply the saved models and the alert rule."""

from array import array
from bisect import bisect_left
from pathlib import Path
from typing import Optional


MODELS = Path(__file__).resolve().parents[1] / "models"
MODEL_PATH = MODELS / "delay_regression.json"
LIVE_MODEL_PATH = MODELS / "delay_regression_live.json"
PROBABILITY_MODEL_PATH = MODELS / "delay_probability.json"
LIVE_PROBABILITY_MODEL_PATH = MODELS / "delay_probability_live.json"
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
    if selected == "catboost":
        return boosted_delay(row, model["catboost"])
    if selected != "median_regression":
        raise ValueError(f"Unknown predictor: {selected}")
    regression = model["regression"]
    return regression["intercept"] + sum(
        coefficient * feature_value(row, name, regression["fill_values"])
        for name, coefficient in regression["coefficients"].items()
    )


def boosted_delay(row: dict, boosted: dict) -> float:
    """Sum the oblivious trees of an exported CatBoost model."""
    # CatBoost compares values with split borders in single precision.
    values = array("f", (feature_value(row, name, boosted["fill_values"]) for name in boosted["features"]))
    total = 0.0
    for tree in boosted["trees"]:
        leaf = 0
        for bit, (feature, border) in enumerate(tree["splits"]):
            if values[feature] > border:
                leaf |= 1 << bit
        total += tree["leaves"][leaf]
    return boosted["scale"] * total + boosted["bias"]


def check_boosted(model: dict) -> None:
    """Reject a damaged export that would fail only on rare inputs."""
    if model["selected"] != "catboost":
        return
    boosted = model["catboost"]
    for tree in boosted["trees"]:
        if len(tree["leaves"]) != 1 << len(tree["splits"]) or not all(
            0 <= feature < len(boosted["features"]) for feature, _ in tree["splits"]
        ):
            raise ValueError("Damaged CatBoost trees")


def contributions(row: dict, model: dict) -> dict:
    """Change of the forecast against the model's typical value of each observed input."""
    key = {"median_regression": "regression", "catboost": "catboost"}.get(model["selected"])
    if key is None:
        return {}
    fill_values = model[key]["fill_values"]
    names = model[key]["features"] if key == "catboost" else model[key]["coefficients"]
    observed = [name for name in names if row.get(name) not in (None, "")]
    if key == "regression":
        coefficients = model[key]["coefficients"]
        return {name: coefficients[name] * (float(row[name]) - fill_values[name]) for name in observed}
    delay = predict_delay(row, model)
    return {name: delay - predict_delay({**row, name: fill_values[name]}, model) for name in observed}


def predict_probability(value: float, model: dict) -> float:
    index = bisect_left(model["upper_bounds_s"], value)
    return model["probabilities"][index]


def is_alert(delay: Optional[float], probability: Optional[float]) -> bool:
    return (delay is not None and probability is not None
            and delay > DELAY_THRESHOLD_S and probability >= MIN_ALERT_PROBABILITY)
