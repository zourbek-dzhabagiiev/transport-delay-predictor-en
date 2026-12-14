import io
import unittest

from backend.matching import TRACK_RETENTION_NS, LiveMatcher, Stop
from backend.ndtp import Telemetry, read_telemetry
from scripts.build_features import NS_PER_SECOND
from scripts.replay_ndtp import handshake, realtime


T0 = 1_767_670_000
FIRST = Stop("1", T0 * NS_PER_SECOND, 55.0, 37.0, "A")
TARGET = Stop("2", (T0 + 900) * NS_PER_SECOND, 55.1, 37.1, "B")


def packet(second, lat=55.0, lon=37.0, valid=True, unit_id=7):
    return Telemetry(unit_id, T0 + second, lat, lon, valid, 20, 90)


def matcher():
    return LiveMatcher({7: "100"}, {"100": (FIRST, TARGET)}, radius_m=50)


class LiveMatcherTest(unittest.TestCase):
    def test_ready_state_has_passed_stop_deviation_and_target(self):
        live = matcher()
        live.observe(packet(30))
        state = live.observe(packet(100, lat=55.01))

        self.assertEqual(state["status"], "ready")
        self.assertEqual(state["trId"], "100")
        self.assertEqual(state["lastStopId"], "1")
        self.assertEqual(state["features"]["cur_dev_s"], 30)
        self.assertEqual(state["features"]["dev_age_s"], 70)
        self.assertEqual(state["targetStopId"], "2")
        self.assertEqual(state["horizonS"], 800)

    def test_packet_order_does_not_change_state(self):
        early, late = packet(30), packet(100, lat=55.01)
        ordered, shuffled = matcher(), matcher()
        ordered.observe(early)
        shuffled.observe(late)

        self.assertEqual(shuffled.observe(early), ordered.observe(late))

    def test_unknown_unit(self):
        self.assertEqual(matcher().observe(packet(30, unit_id=8))["status"], "unknown_unit")

    def test_invalid_gps_neither_passes_a_stop_nor_refreshes_position(self):
        live = matcher()
        self.assertEqual(live.observe(packet(30, valid=False))["status"], "stale_gps")
        live.observe(packet(40, lat=55.01))

        self.assertEqual(live.observe(packet(300, valid=False))["status"], "stale_gps")

    def test_no_passed_stop(self):
        self.assertEqual(matcher().observe(packet(30, lat=55.01))["status"], "no_passed_stop")

    def test_no_target_after_the_last_window(self):
        live = matcher()
        live.observe(packet(30))

        self.assertEqual(live.observe(packet(700, lat=55.01))["status"], "no_target")

    def test_time_outside_schedule(self):
        state = matcher().observe(packet(86_400, lat=55.01))

        self.assertEqual(state["status"], "no_passed_stop")

    def test_overdue_stop_is_reported_before_it_is_reached(self):
        pending = Stop("3", (T0 + 60) * NS_PER_SECOND, 55.05, 37.05, "C")
        live = LiveMatcher({7: "100"}, {"100": (FIRST, pending, TARGET)}, radius_m=50)
        live.observe(packet(0))
        state = live.observe(packet(150, lat=55.01))

        self.assertEqual(state["features"]["overdue_s"], 90)

    def test_track_older_than_the_retention_window_is_dropped(self):
        live = matcher()
        retention_s = TRACK_RETENTION_NS // NS_PER_SECOND
        live.observe(packet(0))
        live.observe(packet(10))
        live.observe(packet(retention_s + 5, lat=55.01))

        _, fixes = live.track(7, "100")

        self.assertEqual([fix.at_ns // NS_PER_SECOND - T0 for fix in fixes], [10, retention_s + 5])

    def test_replayed_frames_are_read_back_unchanged(self):
        events = [packet(30), packet(40, lat=-55.0, lon=-37.0, valid=False)]
        data = handshake(7) + b"".join(realtime(event, i) for i, event in enumerate(events, 1))

        self.assertEqual(list(read_telemetry(io.BytesIO(data))), events)


if __name__ == "__main__":
    unittest.main()
