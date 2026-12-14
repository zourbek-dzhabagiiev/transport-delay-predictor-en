"""Load, check and run the delay and probability models."""

import json
from math import inf, isfinite
from pathlib import Path

from ml.explain import factors
from ml.features import build_features, segment_features
from ml.models import check_boosted, predict_delay, predict_probability


def read_models(model_path: Path, probability_model_path: Path) -> tuple[dict, dict]:
    with model_path.open(encoding="utf-8") as source:
        model = json.load(source)
    with probability_model_path.open(encoding="utf-8") as source:
        probability_model = json.load(source)
    check_boosted(model)
    if probability_model["input"] not in ("cur_dev_s", "forecast_s"):
        raise ValueError("Unknown probability input")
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
    value = delay if probability_model["input"] == "forecast_s" else float(row["cur_dev_s"])
    probability = predict_probability(value, probability_model)
    if not isfinite(delay) or not 0 <= probability <= 1:
        raise ValueError("Invalid forecast or probability")
    return delay, probability


def load_live_models(model_path: Path, probability_model_path: Path) -> tuple[dict, dict, float, dict]:
    model, probability_model = read_models(model_path, probability_model_path)
    radius_m = float(model["radius_m"])
    if not isfinite(radius_m) or radius_m <= 0:
        raise ValueError("Invalid matching radius")
    # Without recorded points to replay, probe rows stand in for them: one with numbers,
    # one without motion data. Every probability bin is read once.
    observed = dict.fromkeys(("cur_dev_s", "median_dev_s", "dev_age_s", "overdue_s",
                              "horizon_s", "mean_speed_kmh", "idle_s", "gps_age_s"), 1.0)
    observed.update(segment_features((), 0, 0, 0), seg_speed_kmh=1.0)
    silent = {**observed, **vars(build_features(0, [])), "seg_speed_kmh": None}
    for row in (observed, silent):
        factors(row, model, predict(row, model, probability_model)[0])
    for bound in (*probability_model["upper_bounds_s"], inf):
        if not 0 <= predict_probability(bound, probability_model) <= 1:
            raise ValueError("Invalid probability table")
    return model, probability_model, radius_m, dict(checked_evaluation(model))
