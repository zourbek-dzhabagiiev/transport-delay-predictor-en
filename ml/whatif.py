"""Recalculate a forecast with some observations replaced by hypothetical values."""

from ml.features import segment_features
from ml.inference import predict


# API name of each input that can be replaced: model feature and allowed values.
INPUTS = {
    "curDevS": ("cur_dev_s", -3600.0, 3600.0),
    "meanSpeedKmh": ("mean_speed_kmh", 0.0, 120.0),
    "idleS": ("idle_s", 0.0, 300.0),
}


def current_inputs(row: dict) -> dict:
    """Values of the replaceable inputs; None where telemetry gave nothing."""
    return {name: None if row[feature] in (None, "") else float(row[feature])
            for name, (feature, _, _) in INPUTS.items()}


def changed_row(row: dict, changes: dict, stops: tuple, at_ns: int, target_ns: int) -> dict:
    changed = {**row, **{INPUTS[name][0]: value for name, value in changes.items()}}
    if "curDevS" in changes:
        # The deviation places the vehicle on the planned path, and in the stream the
        # median of recent passes moves with it. Without this the inputs would disagree.
        shift = changes["curDevS"] - float(row["cur_dev_s"])
        if "median_dev_s" in row:
            changed["median_dev_s"] = row["median_dev_s"] + shift
        changed.update(segment_features(stops, changes["curDevS"], at_ns, target_ns))
    return changed


def what_if(row: dict, changes: dict, model: dict, probability_model: dict,
            stops: tuple, at_ns: int, target_ns: int) -> dict:
    forecasts = {}
    for name, values in (("base", row), ("changed", changed_row(row, changes, stops, at_ns, target_ns))):
        delay, probability = predict(values, model, probability_model)
        forecasts[name] = {"forecastS": delay, "probability": probability}
    return {"inputs": current_inputs(row), **forecasts}
