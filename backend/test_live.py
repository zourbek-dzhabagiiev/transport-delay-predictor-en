import io
import json
import socket
import tempfile
import threading
import unittest
from dataclasses import replace
from http.server import ThreadingHTTPServer
from urllib.error import HTTPError
from pathlib import Path
from unittest.mock import patch
from urllib.request import urlopen

from backend.api import make_handler
from backend.live import MAX_SILENCE_S, LiveHandler, LiveSource, ScheduleClock
from backend.ndtp import NDTPServer, read_telemetry
from ml import DATASET, LIVE_MODEL_PATH, LIVE_PROBABILITY_MODEL_PATH, format_timestamp_ns, parse_timestamp_ns
from scripts.replay_ndtp import DEMO_FROM, DEMO_VEHICLE, DEMO_UNTIL, handshake, load_track, realtime


EMULATOR_NOW_S = 1_797_000_000


def track(until=DEMO_UNTIL):
    return load_track(
        DATASET / "validate" / "traffic.csv", DEMO_VEHICLE,
        parse_timestamp_ns(DEMO_FROM), parse_timestamp_ns(until),
    )


def frames(events):
    return handshake(events[0].unit_id) + b"".join(
        realtime(event, index) for index, event in enumerate(events, 1)
    )


class LiveSourceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.events = list(read_telemetry(io.BytesIO(frames(track()))))

    def setUp(self):
        self.now = 0.0
        self.live = LiveSource(clock=lambda: self.now)

    def play(self, events):
        for event in events:
            self.live.observe(event)

    def send_over_tcp(self, events):
        with NDTPServer(("127.0.0.1", 0), LiveHandler) as receiver:
            receiver.live = self.live
            threading.Thread(target=receiver.serve_forever, daemon=True).start()
            with socket.create_connection(receiver.server_address, timeout=60) as connection:
                connection.sendall(frames(events))
                connection.shutdown(socket.SHUT_WR)
                # The receiver closes its side once it has handled every packet.
                self.assertEqual(connection.recv(1), b"")
            receiver.shutdown()

    def assert_followed_to_the_end(self):
        vehicle, = self.live.snapshot()["vehicles"]
        last = self.events[-1]
        self.assertEqual(parse_timestamp_ns(vehicle["pointT"]), last.timestamp * 10**9)
        self.assertEqual((vehicle["lat"], vehicle["lon"]), (last.lat, last.lon))
        return vehicle

    def test_unusable_model_is_reported_at_startup_and_telemetry_keeps_flowing(self):
        model = json.loads(LIVE_MODEL_PATH.read_text(encoding="utf-8"))
        probability = json.loads(LIVE_PROBABILITY_MODEL_PATH.read_text(encoding="utf-8"))
        boosted = model["catboost"]

        def damaged(**changes):
            return {**model, "catboost": {**boosted, **changes}}

        broken = {
            "unknown predictor": ({"radius_m": 50, "selected": "bogus"}, probability),
            "unknown feature": (damaged(features=["doors", *boosted["features"][1:]]), probability),
            "text fill value": (damaged(fill_values={**boosted["fill_values"], "idle_s": "x"}), probability),
            "missing leaf": (damaged(trees=[{**boosted["trees"][0], "leaves": boosted["trees"][0]["leaves"][:-1]}]),
                             probability),
            "unknown probability input": (model, {**probability, "input": "doors"}),
            "negative radius": ({**model, "radius_m": -1}, probability),
            "non-finite evaluation": ({**model, "offline_evaluation": {"mae_s": float("nan")}}, probability),
            "missing last probability": (model, {**probability, "probabilities": probability["probabilities"][:-1]}),
        }
        for case, (delay_model, probability_model) in broken.items():
            with self.subTest(case), tempfile.TemporaryDirectory() as directory:
                delay_path, probability_path = Path(directory, "delay.json"), Path(directory, "probability.json")
                delay_path.write_text(json.dumps(delay_model), encoding="utf-8")
                probability_path.write_text(json.dumps(probability_model), encoding="utf-8")
                with self.assertLogs("live", "WARNING"):
                    self.live = LiveSource(model_path=delay_path, probability_model_path=probability_path,
                                           clock=lambda: self.now)
                self.assertEqual(self.live.status()["connection"], "modelDown")
                self.assertIsNone(self.live.status()["maeS"])
                self.send_over_tcp(self.events)
                vehicle = self.assert_followed_to_the_end()
                self.assertIsNotNone(vehicle["curDevS"])
                self.assertIsNone(vehicle["forecastS"])

    def test_failed_forecast_is_logged_and_the_connection_survives(self):
        with patch("ml.inference.predict_delay", side_effect=ZeroDivisionError), \
                self.assertLogs("live", "ERROR"):
            self.send_over_tcp(self.events)
        self.assertIsNone(self.assert_followed_to_the_end()["forecastS"])
        self.assertEqual(self.live.alerts(), [])

    def test_failed_explanation_keeps_the_forecast_and_the_alert(self):
        with patch("backend.live.explain", side_effect=ZeroDivisionError), \
                self.assertLogs("live", "ERROR"):
            self.send_over_tcp(self.events)
        self.assert_followed_to_the_end()
        self.assertTrue(self.live.alerts())

    def test_failed_event_does_not_close_the_connection(self):
        observe, calls = self.live.observe, []

        def fail_once(event):
            calls.append(event)
            if len(calls) == 1:
                raise ZeroDivisionError
            return observe(event)

        with patch.object(self.live, "observe", fail_once), self.assertLogs("ndtp", "ERROR"):
            self.send_over_tcp(self.events)
        self.assert_followed_to_the_end()

    def test_replayed_track_reaches_snapshot_forecast_and_one_alert_per_visit(self):
        self.assertEqual(self.live.status()["connection"], "offline")
        self.assertEqual(self.live.snapshot()["vehicles"], [])
        self.play(self.events)

        self.assertEqual(self.live.status()["connection"], "online")
        vehicle, = self.live.snapshot()["vehicles"]
        self.assertEqual(vehicle["trId"], int(DEMO_VEHICLE))
        self.assertLessEqual(vehicle["pointT"], DEMO_UNTIL)
        self.assertTrue(vehicle["devHistory"])
        self.assertLessEqual(vehicle["devHistory"][-1]["t"], vehicle["pointT"])
        self.assertTrue(any("delayS" in point for point in vehicle["route"]))
        alerts = self.live.alerts()
        self.assertTrue(alerts)
        self.assertTrue(all(a["forecastS"] > 120 and a["id"].startswith("live:") for a in alerts))
        self.play(self.events[-20:])
        self.assertEqual(self.live.alerts(), alerts)

    def test_silent_device_loses_its_forecast_but_stays_on_the_map(self):
        for event in self.events:
            self.live.observe(event)
            if self.live.snapshot()["vehicles"][0]["forecastS"] is not None:
                break
        self.assertTrue(600 < self.live.snapshot()["vehicles"][0]["horizonS"] <= 900)
        self.now = MAX_SILENCE_S + 1

        vehicle, = self.live.snapshot()["vehicles"]
        self.assertIsNone(vehicle["forecastS"])
        self.assertEqual(vehicle["liveStatus"], "no_signal")
        self.assertIsNotNone(vehicle["lat"])
        self.assertEqual(self.live.status()["connection"], "offline")

    def test_http_source_parameter_selects_the_data(self):
        class History:
            def snapshot(self, at_ns):
                return {"from": "history"}

            status = alerts = snapshot

        self.play(self.events[:3])
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(History(), 0, self.live))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        base = f"http://127.0.0.1:{server.server_port}/api/v1/snapshot"

        def get(query):
            with urlopen(base + query) as response:
                return json.load(response)

        self.assertEqual(get(""), {"from": "history"})
        self.assertEqual(get("?source=history"), {"from": "history"})
        self.assertEqual(get("?source=emulator")["vehicles"][0]["trId"], int(DEMO_VEHICLE))
        for query in ("?source=x", "?source=emulator&at=2026-03-06%2007:45:00"):
            with self.assertRaises(HTTPError) as error:
                get(query)
            self.assertEqual(error.exception.code, 400)
            error.exception.close()


class ScheduleClockTest(unittest.TestCase):
    def test_first_packet_is_anchored_and_later_ones_are_sped_up(self):
        clock = ScheduleClock(1000, speed=10)
        times = [clock(EMULATOR_NOW_S + offset) for offset in (0, 3, -1)]

        self.assertEqual(times, [1000, 1030, 990])

    def test_emulator_times_lead_to_a_forecast_and_an_alert(self):
        recorded = track(DEMO_UNTIL)
        start = recorded[0].timestamp
        live = LiveSource(shift=ScheduleClock(start, speed=10))

        for event in recorded:
            live.observe(replace(event, timestamp=EMULATOR_NOW_S + (event.timestamp - start) // 10))

        vehicle, = live.snapshot()["vehicles"]
        self.assertGreater(vehicle["forecastS"], 120)
        self.assertEqual(vehicle["target"]["plannedAt"][:10], "2026-03-06")
        self.assertTrue(live.alerts())

    def test_unknown_unit_does_not_anchor_the_clock(self):
        recorded = track(DEMO_UNTIL)
        live = LiveSource(shift=ScheduleClock(recorded[0].timestamp, speed=10))

        live.observe(replace(recorded[0], unit_id=1, timestamp=EMULATOR_NOW_S - 500))
        live.observe(replace(recorded[0], timestamp=EMULATOR_NOW_S))

        vehicle, = live.snapshot()["vehicles"]
        self.assertEqual(vehicle["pointT"][:19], format_timestamp_ns(recorded[0].timestamp * 1_000_000_000)[:19])


if __name__ == "__main__":
    unittest.main()
