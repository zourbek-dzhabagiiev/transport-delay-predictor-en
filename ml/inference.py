"""Load, check and run the delay and probability models."""

import json
from math import inf, isfinite
from pathlib import Path

from ml.explain import factors
from ml.features import build_features
from ml.models import predict_delay, predict_probability


def read_models(model_path: Path, probability_model_path: Path) -> tuple[dict, dict]:
    with model_path.open(encoding="utf-8") as source:
        model = json.load(source)
    with probability_model_path.open(encoding="utf-8") as source:
        probability_model = json.load(source)
    return model, probability_model


def checked_evaluation(model: dict) -> dict:
    evaluation = model.get("offline_evaluation", {})
    if not isinstance(evaluation, dict) or any(
        value is not None and not isfinite(value)
        for value in (evaluation.get("mae_s"), evaluation.get("baseline_mae_s"))
    ):
        raise ValueError("Invalid offline evaluation")
    return evaluation


def predict(row: dict, model: dict, probability_model: dict) -> tuple[float, float]:
    delay = predict_delay(row, model)
    probability = predict_probability(float(row["cur_dev_s"]), probability_model)
    if not isfinite(delay) or not 0 <= probability <= 1:
        raise ValueError("Invalid forecast or probability")
    return delay, probability


def load_live_models(model_path: Path, probability_model_path: Path) -> tuple[dict, dict, float, dict]:
    model, probability_model = read_models(model_path, probability_model_path)
    radius_m = float(model["radius_m"])
    if not isfinite(radius_m) or radius_m <= 0:
        raise ValueError("Invalid matching radius")
    # Without recorded points to replay, probe rows stand in for them: one with numbers,
    # one without motion data, and a deviation for every probability bin.
    observed = dict.fromkeys(("cur_dev_s", "median_dev_s", "dev_age_s", "overdue_s",
                              "horizon_s", "mean_speed_kmh", "idle_s", "gps_age_s"), 1.0)
    silent = {**observed, **vars(build_features(0, []))}
    for row in (observed, silent):
        factors(row, model, predict(row, model, probability_model)[0])
    for bound in (*probability_model["cur_dev_upper_bounds_s"], inf):
        predict({**observed, "cur_dev_s": bound}, {"selected": "zero"}, probability_model)
    return model, probability_model, radius_m, dict(checked_evaluation(model))
