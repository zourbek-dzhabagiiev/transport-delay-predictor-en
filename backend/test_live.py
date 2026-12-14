import io
import json
import threading
import unittest
from http.server import ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import urlopen

from backend.api import make_handler
from backend.live import MAX_SILENCE_S, LiveSource
from backend.ndtp import read_telemetry
from scripts.build_features import DATASET, parse_timestamp_ns
from scripts.replay_ndtp import handshake, load_track, realtime


def track():
    return load_track(
        DATASET / "validate" / "traffic.csv", "7001",
        parse_timestamp_ns("2026-01-06 03:00:00"), parse_timestamp_ns("2026-01-06 03:40:00"),
    )


class LiveSourceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        events = track()
        data = handshake(events[0].unit_id) + b"".join(
            realtime(event, index) for index, event in enumerate(events, 1)
        )
        cls.events = list(read_telemetry(io.BytesIO(data)))

    def setUp(self):
        self.now = 0.0
        self.live = LiveSource(clock=lambda: self.now)

    def play(self, events):
        for event in events:
            self.live.observe(event)

    def test_replayed_track_reaches_snapshot_forecast_and_one_alert_per_visit(self):
        self.assertEqual(self.live.status()["connection"], "offline")
        self.assertEqual(self.live.snapshot()["vehicles"], [])
        self.play(self.events)

        self.assertEqual(self.live.status()["connection"], "online")
        vehicle, = self.live.snapshot()["vehicles"]
        self.assertEqual(vehicle["trId"], 7001)
        self.assertLessEqual(vehicle["pointT"], "2026-01-06 03:40:00")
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
        self.assertEqual(get("?source=emulator")["vehicles"][0]["trId"], 7001)
        for query in ("?source=x", "?source=emulator&at=2026-01-06%2003:40:00"):
            with self.assertRaises(HTTPError) as error:
                get(query)
            self.assertEqual(error.exception.code, 400)
            error.exception.close()


if __name__ == "__main__":
    unittest.main()
