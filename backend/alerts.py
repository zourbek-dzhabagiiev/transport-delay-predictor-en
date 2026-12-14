"""Index the first qualifying forecast for each planned stop visit in history."""

from bisect import bisect_right

from scripts.build_features import parse_timestamp_ns
from scripts.train_probability import DELAY_THRESHOLD_S


MIN_ALERT_PROBABILITY = 0.5


class HistoryAlerts:
    def __init__(self, history, forecasts):
        records = {}
        for at_ns, tr_id, forecast in forecasts.iter_points():
            delay = forecast["forecastS"]
            probability = forecast["probability"]
            if delay is None or probability is None or delay <= DELAY_THRESHOLD_S or probability < MIN_ALERT_PROBABILITY:
                continue
            target = forecast["target"]
            alert_id = f'{tr_id}:{target["stopId"]}:{target["plannedAt"]}'
            if alert_id in records or tr_id not in history.snapshot(at_ns):
                continue
            records[alert_id] = (at_ns, parse_timestamp_ns(target["plannedAt"]), {
                "id": alert_id,
                "trId": int(tr_id),
                "t": forecast["pointT"],
                "targetAddress": target["address"],
                "curDevS": forecast["curDevS"],
                "forecastS": forecast["forecastS"],
                "pattern": "",
            })
        self._records = tuple(records.values())
        self._times = tuple(at_ns for at_ns, _, _ in self._records)

    def at(self, at_ns: int) -> list[dict]:
        end = bisect_right(self._times, at_ns)
        return [{**record, "active": at_ns < planned_ns}
                for _, planned_ns, record in reversed(self._records[:end])]
