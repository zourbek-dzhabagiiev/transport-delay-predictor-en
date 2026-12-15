import io
import json
import threading
import unittest
from http.server import ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import urlopen

from backend.api import HistoryAPI, make_handler, replay_time
from backend.forecast import HistoryForecasts
from backend.history import HistorySource
from backend.live import MAX_SILENCE_S, LiveSource
from backend.ndtp import read_telemetry
from backend.test_live import frames, track


TR_ID = "7001"
AT = "2026-03-06 07:45:00"


class WhatIfHttpTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.now = 0.0
        cls.live = LiveSource(clock=lambda: cls.now)
        for event in read_telemetry(io.BytesIO(frames(track()))):
            cls.live.observe(event)
            if cls.live.what_if(TR_ID, {}) is not None:
                break
        api = HistoryAPI(HistorySource(), HistoryForecasts())
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(api, replay_time(AT), cls.live))
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.server.server_port}/api/v1"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        type(self).now = 0.0

    def get(self, path):
        with urlopen(self.base + path) as response:
            return json.load(response)

    def vehicle(self, query=""):
        return next(v for v in self.get(f"/snapshot{query}")["vehicles"] if v["trId"] == int(TR_ID))

    def test_unchanged_inputs_reproduce_the_forecast_of_the_snapshot(self):
        for source in ("history", "emulator"):
            with self.subTest(source):
                result = self.get(f"/what-if?trId={TR_ID}&source={source}")
                vehicle = self.vehicle(f"?source={source}")
                self.assertEqual(result["base"], result["changed"])
                self.assertEqual(result["base"], {key: vehicle[key] for key in ("forecastS", "probability")})
                self.assertEqual(result["inputs"]["curDevS"], vehicle["curDevS"])
                self.assertEqual(result["target"], vehicle["target"])

    def test_effect_follows_the_changed_inputs(self):
        for source in ("history", "emulator"):
            with self.subTest(source):
                path = f"/what-if?trId={TR_ID}&source={source}"
                early, late = (self.get(f"{path}&curDevS={value}") for value in (-60, 600))
                self.assertEqual(early["base"], late["base"])
                self.assertLess(early["changed"]["forecastS"], late["changed"]["forecastS"])
                self.assertLessEqual(early["changed"]["probability"], late["changed"]["probability"])
                slow, fast = (self.get(f"{path}&meanSpeedKmh={value}")["changed"] for value in (0, 40))
                self.assertNotEqual(slow["forecastS"], fast["forecastS"])
        # A recalculation must not leak into the data served to everybody else.
        self.assertEqual(self.vehicle()["curDevS"], self.get(f"/what-if?trId={TR_ID}")["inputs"]["curDevS"])

    def test_vehicle_without_a_forecast_has_nothing_to_recalculate(self):
        for query in ("trId=999", "trId=999&source=emulator", f"trId={TR_ID}&at=2026-03-06%2007:36:00"):
            with self.subTest(query):
                result = self.get(f"/what-if?{query}&idleS=0")
                self.assertIsNone(result["base"])
                self.assertIsNone(result["changed"])
        type(self).now = MAX_SILENCE_S + 1
        self.assertIsNone(self.get(f"/what-if?trId={TR_ID}&source=emulator")["base"])

    def test_bad_parameters_are_rejected(self):
        for query in ("", "trId=x", f"trId={TR_ID}&idleS=301", f"trId={TR_ID}&meanSpeedKmh=-1",
                      f"trId={TR_ID}&curDevS=nan", f"trId={TR_ID}&curDevS=", f"trId={TR_ID}&reserve=1",
                      f"trId={TR_ID}&idleS=1&idleS=2", f"trId={TR_ID}&source=emulator&at=2026-03-06%2007:45:00"):
            with self.subTest(query):
                with self.assertRaises(HTTPError) as error:
                    self.get(f"/what-if?{query}")
                self.assertEqual(error.exception.code, 400)
                error.exception.close()
        with self.assertRaises(HTTPError) as error:
            self.get("/snapshot?trId=1")
        self.assertEqual(error.exception.code, 400)
        error.exception.close()


if __name__ == "__main__":
    unittest.main()
