from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from backend.api import HistoryAPI, replay_time
from backend.forecast import HistoryForecasts
from backend.history import HistorySource
from ml import empty_explanation


class HistoryDegradationTest(unittest.TestCase):
    def test_missing_model_preserves_telemetry_and_observed_deviation(self):
        at_ns = replay_time("2026-01-06 03:50:00")
        history = HistorySource()
        healthy = HistoryAPI(history, HistoryForecasts())
        with TemporaryDirectory() as directory, self.assertLogs("backend.forecast", level="WARNING"):
            degraded = HistoryAPI(history, HistoryForecasts(model_path=Path(directory) / "absent.json"))

        self.assertEqual(healthy.status(at_ns)["connection"], "online")
        status = degraded.status(at_ns)
        self.assertEqual(status["connection"], "modelDown")
        self.assertEqual(status["lastUpdateAt"], "2026-01-06 03:50:00")
        self.assertIsNone(status["maeS"])
        before, after = healthy.snapshot(at_ns), degraded.snapshot(at_ns)
        self.assertEqual(before["nextReplayT"], after["nextReplayT"])
        vehicle = next(vehicle for vehicle in before["vehicles"] if vehicle["trId"] == 7001)
        self.assertIsNotNone(vehicle["curDevS"])
        self.assertGreater(vehicle["forecastS"], 120)
        silent = next(vehicle for vehicle in after["vehicles"] if vehicle["trId"] == 7001)
        self.assertEqual(silent, {
            **vehicle, "forecastS": None, "probability": None, "target": None, "horizonS": None,
            **empty_explanation(), "route": silent["route"],
        })
        self.assertTrue(any(point.get("forecast") for point in vehicle["route"]))
        self.assertFalse(any(point.get("forecast") for point in silent["route"]))
        self.assertTrue(silent["route"] and silent["devHistory"])
        self.assertTrue(healthy.alerts(at_ns))
        self.assertEqual(degraded.alerts(at_ns), [])

        empty_at = replay_time("2026-01-05 00:00:00")
        empty = healthy.snapshot(empty_at)
        self.assertEqual(empty["vehicles"], [])
        self.assertEqual(empty["nextReplayT"], "2026-01-06 03:35:00")
