"""Index the first qualifying forecast for each planned stop visit in history."""

from bisect import bisect_right
from typing import Optional

from scripts.build_features import parse_timestamp_ns
from scripts.train_probability import DELAY_THRESHOLD_S


MIN_ALERT_PROBABILITY = 0.5


def is_alert(delay: Optional[float], probability: Optional[float]) -> bool:
    return (delay is not None and probability is not None
            and delay > DELAY_THRESHOLD_S and probability >= MIN_ALERT_PROBABILITY)


def alert_record(tr_id: str, forecast: dict) -> Optional[dict]:
    delay = forecast["forecastS"]
    if not is_alert(delay, forecast["probability"]):
        return None
    target = forecast["target"]
    return {
        "id": f'{tr_id}:{target["stopId"]}:{target["plannedAt"]}',
        "trId": int(tr_id),
        "t": forecast["pointT"],
        "targetAddress": target["address"],
        "curDevS": forecast["curDevS"],
        "forecastS": delay,
        "pattern": next(iter(forecast.get("patterns", [])), ""),
    }


class HistoryAlerts:
    def __init__(self, history, forecasts):
        records = {}
        for at_ns, tr_id, forecast in forecasts.iter_points():
            record = alert_record(tr_id, forecast)
            if record is None or record["id"] in records or tr_id not in history.snapshot(at_ns):
                continue
            planned_ns = parse_timestamp_ns(forecast["target"]["plannedAt"])
            records[record["id"]] = (at_ns, planned_ns, record)
        self._records = tuple(records.values())
        self._times = tuple(at_ns for at_ns, _, _ in self._records)

    def at(self, at_ns: int) -> list[dict]:
        end = bisect_right(self._times, at_ns)
        return [{**record, "active": at_ns < planned_ns}
                for _, planned_ns, record in reversed(self._records[:end])]
