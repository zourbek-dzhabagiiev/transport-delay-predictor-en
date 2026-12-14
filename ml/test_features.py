import unittest

from ml.features import (
    METRES_PER_DEGREE, MotionFeatures, TelemetrySample, build_features, parse_timestamp_ns,
    segment_features,
)
from ml.matching import Stop


class BuildFeaturesTest(unittest.TestCase):
    def test_future_packets_do_not_change_features(self):
        at = parse_timestamp_ns("2026-01-06 02:10:00")
        samples = [
            TelemetrySample(parse_timestamp_ns("2026-01-06 02:09:45"), True, 2),
            TelemetrySample(at, True, 0),
            TelemetrySample(parse_timestamp_ns("2026-01-06 02:05:00"), True, 28),
            TelemetrySample(parse_timestamp_ns("2026-01-06 02:04:59.999999999"), True, 40),
        ]
        expected = MotionFeatures(mean_speed_kmh=10, idle_s=15, gps_age_s=0)
        self.assertEqual(build_features(at, samples), expected)

        future = TelemetrySample(parse_timestamp_ns("2026-01-06 02:10:00.000000001"), True, 99)
        self.assertEqual(build_features(at, [future, *samples]), expected)

    def test_missing_gps_does_not_become_zero_speed_or_idle(self):
        at = parse_timestamp_ns("2026-01-06 02:10:00")
        invalid = TelemetrySample(parse_timestamp_ns("2026-01-06 02:09:45"), False, 0)
        self.assertEqual(build_features(at, [invalid]), MotionFeatures(None, None, None))
        self.assertEqual(build_features(at, []), MotionFeatures(None, None, None))

        samples = [
            TelemetrySample(parse_timestamp_ns("2026-01-06 02:09:30"), True, 0),
            invalid,
            TelemetrySample(at, True, None),
        ]
        self.assertEqual(build_features(at, samples), MotionFeatures(0, None, 0))

    def test_idle_does_not_bridge_long_gaps(self):
        at = parse_timestamp_ns("2026-01-06 02:10:00")
        samples = [
            TelemetrySample(parse_timestamp_ns("2026-01-06 02:09:10"), True, 0),
            TelemetrySample(at, True, 1),
        ]
        self.assertEqual(build_features(at, samples), MotionFeatures(0.5, None, 0))
