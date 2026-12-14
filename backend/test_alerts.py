import unittest
from types import SimpleNamespace

from backend.alerts import HistoryAlerts
from scripts.build_features import parse_timestamp_ns


class HistoryAlertsTest(unittest.TestCase):
    def test_cutoff_thresholds_and_one_alert_per_stop_visit(self):
        def point(minute, delay, probability, tr_id="1"):
            time = f"2026-01-06 03:{minute}:00"
            return parse_timestamp_ns(time), tr_id, {
                "pointT": time,
                "curDevS": 210,
                "forecastS": delay,
                "probability": probability,
                "target": {"stopId": "5", "address": "Остановка", "plannedAt": "2026-01-06 03:51:00"},
            }

        first = point(38, 147, 0.5)
        duplicate = point(39, 190, 0.6)
        no_telemetry = point(40, 190, 0.6, tr_id="2")
        history = SimpleNamespace(snapshot=lambda _: {"1": object()})
        forecasts = SimpleNamespace(iter_points=lambda: iter([
            point(36, 120, 0.6), point(37, 147, 0.49), first, duplicate, no_telemetry,
        ]))
        journal = HistoryAlerts(history, forecasts)

        self.assertEqual(journal.at(first[0] - 1), [])
        record, = journal.at(first[0])
        self.assertEqual(record["forecastS"], 147)
        self.assertTrue(record["active"])
        self.assertEqual(journal.at(no_telemetry[0]), [record])
        self.assertEqual(journal.at(no_telemetry[0]), [record])
        arrival = parse_timestamp_ns("2026-01-06 03:51:00")
        self.assertEqual(journal.at(arrival), [{**record, "active": False}])
