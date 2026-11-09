"""Run the saved delay predictor at the recorded validate forecast points."""

from bisect import bisect_right
import csv
import json
from pathlib import Path
from typing import Optional

from backend.history import optional_number
from scripts.build_features import DATASET, iter_feature_rows, parse_timestamp_ns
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


class HistoryForecasts:
    def __init__(self, dataset_dir: Path = DATASET, model_path: Path = MODEL_PATH):
        with model_path.open(encoding="utf-8") as source:
            self.model = json.load(source)

        stops = load_stops(dataset_dir / "validate" / "schedule_plan.csv")
        self._points = {}
        for row in iter_feature_rows("validate", dataset_dir):
            stop = stops.get((row["tr_id"], row["target_stop_id"], row["target_time_begin"]))
            if stop is not None and 600 < row["horizon_s"] <= 900:
                key = (parse_timestamp_ns(row["T"]), row["tr_id"])
                self._points[key] = row, target_stop(row, stop)
        self._times = sorted({at_ns for at_ns, _ in self._points})

    @property
    def first_point_ns(self) -> int:
        return self._times[0]

    def next_point_ns(self, at_ns: int) -> Optional[int]:
        index = bisect_right(self._times, at_ns)
        return self._times[index] if index < len(self._times) else None

    def at(self, tr_id: str, at_ns: int) -> Optional[dict]:
        point = self._points.get((at_ns, tr_id))
        if point is None:
            return None
        row, target = point
        return {
            "pointT": row["T"],
            "curDevS": float(row["cur_dev_s"]),
            "forecastS": predict_delay(row, self.model),
            "target": target,
            "horizonS": row["horizon_s"],
        }

    def offline_evaluation(self) -> dict:
        evaluation = self.model.get("offline_evaluation", {})
        return {
            "maeS": evaluation.get("mae_s"),
            "baselineMaeS": evaluation.get("baseline_mae_s"),
            "maeScope": "offline" if evaluation else None,
            "maeSplit": evaluation.get("split"),
            "maeSampleCount": evaluation.get("sample_count"),
        }
