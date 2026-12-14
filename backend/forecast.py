"""Run the saved delay predictor at the recorded validate forecast points."""

from bisect import bisect_right
import csv
import json
import logging
from math import isfinite
from pathlib import Path
from typing import Optional

from backend.explain import empty_explanation, explain
from backend.history import optional_number
from backend.matching import DEFAULT_RADIUS_M, load_schedule
from scripts.build_features import DATASET, iter_feature_rows, parse_timestamp_ns
from scripts.train_live import load_fixes
from scripts.train_probability import MODEL_PATH as PROBABILITY_MODEL_PATH, predict_probability
from scripts.train_regression import MODEL_PATH, predict_delay


def load_stops(path: Path) -> dict:
    with path.open(encoding="utf-8", newline="") as source:
        return {
            (row["tr_id"], row["tt_action_item_id"], row["time_begin"]): row
            for row in csv.DictReader(source)
        }


def target_stop(row: dict, stop: dict) -> dict:
    coordinates = stop["geom"].removeprefix("POINT (").removesuffix(")").split()
    lon, lat = map(optional_number, coordinates) if len(coordinates) == 2 else (None, None)
    return {
        "stopId": row["target_stop_id"],
        "address": stop["building_address"] or "Адрес не указан",
        "lat": lat,
        "lon": lon,
        "plannedAt": row["target_time_begin"],
    }


def checked_evaluation(model: dict) -> dict:
    evaluation = model.get("offline_evaluation", {})
    if not isinstance(evaluation, dict) or any(
        value is not None and not isfinite(value)
        for value in (evaluation.get("mae_s"), evaluation.get("baseline_mae_s"))
    ):
        raise ValueError("Invalid offline evaluation")
    return evaluation


class HistoryForecasts:
    def __init__(self, dataset_dir: Path = DATASET, model_path: Path = MODEL_PATH,
                 probability_model_path: Path = PROBABILITY_MODEL_PATH):
        stops = load_stops(dataset_dir / "validate" / "schedule_plan.csv")
        self._points = {}
        for row in iter_feature_rows("validate", dataset_dir):
            stop = stops.get((row["tr_id"], row["target_stop_id"], row["target_time_begin"]))
            if stop is not None and 600 < row["horizon_s"] <= 900:
                key = (parse_timestamp_ns(row["T"]), row["tr_id"])
                self._points[key] = row, target_stop(row, stop)
        self._times = sorted({at_ns for at_ns, _ in self._points})
        self._predictions = None
        self._explanations = {}
        self._evaluation = {}
        try:
            with model_path.open(encoding="utf-8") as source:
                model = json.load(source)
            with probability_model_path.open(encoding="utf-8") as source:
                probability_model = json.load(source)
            predictions = {}
            for key, (row, _) in self._points.items():
                delay = predict_delay(row, model)
                probability = predict_probability(float(row["cur_dev_s"]), probability_model)
                if not isfinite(delay) or not 0 <= probability <= 1:
                    raise ValueError("Invalid forecast or probability")
                predictions[key] = delay, probability
            schedule = load_schedule(dataset_dir / "validate" / "schedule_plan.csv")
            fixes = load_fixes("validate", dataset_dir)
            explanations = {}
            for (at_ns, tr_id), (row, _) in self._points.items():
                explanations[at_ns, tr_id] = explain(
                    *predictions[at_ns, tr_id], row, model,
                    schedule.get(tr_id, ()), fixes.get(tr_id, []), at_ns, DEFAULT_RADIUS_M,
                )
            evaluation = checked_evaluation(model)
        except (OSError, ValueError, KeyError, TypeError, AttributeError, IndexError, OverflowError) as error:
            logging.getLogger(__name__).warning("Forecast model unavailable: %s", error)
        else:
            self._predictions = predictions
            self._explanations = explanations
            self._evaluation = evaluation

    @property
    def available(self) -> bool:
        return self._predictions is not None

    @property
    def first_point_ns(self) -> int:
        return self._times[0]

    def next_point_ns(self, at_ns: int) -> Optional[int]:
        index = bisect_right(self._times, at_ns)
        return self._times[index] if index < len(self._times) else None

    def iter_points(self):
        for at_ns, tr_id in sorted(self._points):
            yield at_ns, tr_id, self.at(tr_id, at_ns)

    def at(self, tr_id: str, at_ns: int) -> Optional[dict]:
        key = at_ns, tr_id
        point = self._points.get(key)
        if point is None:
            return None
        row, target = point
        delay, probability = self._predictions[key] if self._predictions is not None else (None, None)
        return {
            "pointT": row["T"],
            "curDevS": float(row["cur_dev_s"]),
            "forecastS": delay,
            "probability": probability,
            "target": target if delay is not None else None,
            "horizonS": row["horizon_s"] if delay is not None else None,
            **(self._explanations.get(key) or empty_explanation()),
        }

    def offline_evaluation(self) -> dict:
        evaluation = self._evaluation
        return {
            "maeS": evaluation.get("mae_s"),
            "baselineMaeS": evaluation.get("baseline_mae_s"),
            "maeScope": "offline" if evaluation else None,
            "maeSplit": evaluation.get("split"),
            "maeSampleCount": evaluation.get("sample_count"),
        }
