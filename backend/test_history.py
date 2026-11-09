import csv
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from backend.history import HistorySource
from scripts.build_features import parse_timestamp_ns


class HistorySourceTest(unittest.TestCase):
    def test_snapshot_includes_cutoff_and_excludes_future_packets(self):
        cutoff = "2026-01-06 03:35:00"
        future = f"{cutoff}.000000001"
        with TemporaryDirectory() as directory:
            traffic_path = Path(directory) / "traffic.csv"
            with traffic_path.open("w", encoding="utf-8", newline="") as stream:
                writer = csv.writer(stream)
                writer.writerow(("tr_id", "event_time", "location_valid", "lat", "lon", "speed", "heading"))
                writer.writerows([
                    ("1", future, "False", 55.73, 37.85, 10, 0),
                    ("2", future, "True", 55.71, 37.85, 10, 0),
                    ("1", cutoff, "True", 55.72, 37.85, 15, 0),
                    ("1", "2026-01-06 03:34:59", "True", 55.70, 37.85, 20, 0),
                ])
            history = HistorySource(traffic_path)

        at_ns = parse_timestamp_ns(cutoff)
        before = history.snapshot(at_ns - 1)
        current = history.snapshot(at_ns)
        after = history.snapshot(at_ns + 1)

        self.assertEqual(history.snapshot(at_ns - 1_000_000_001), {})
        self.assertEqual(before["1"].lat, 55.70)
        self.assertEqual(set(current), {"1"})
        self.assertEqual(current["1"].event_time, cutoff)
        self.assertEqual(current["1"].lat, 55.72)
        self.assertEqual(set(after), {"1", "2"})
        self.assertEqual(after["1"].event_time, future)
        self.assertFalse(after["1"].location_valid)
        self.assertIsNone(after["1"].lat)
        self.assertEqual(after["2"].lat, 55.71)
        self.assertEqual(history.last_fix_at("1", at_ns + 1), cutoff)
        self.assertIsNone(history.last_fix_at("2", at_ns))
        self.assertEqual(history.snapshot(at_ns), current)
