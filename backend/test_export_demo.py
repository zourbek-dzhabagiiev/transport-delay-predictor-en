import json
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

from backend.api import HistoryAPI, make_handler
from backend.forecast import HistoryForecasts
from backend.history import HistorySource
from backend.export_demo import export_demo, export_site


class ExportDemoTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        cls.output = Path(cls.directory.name)
        export_demo(cls.output)
        cls.times = cls.read("index.json")["frames"]

    @classmethod
    def tearDownClass(cls):
        cls.directory.cleanup()

    @classmethod
    def read(cls, name):
        return json.loads((cls.output / name).read_text(encoding="utf-8"))

    def frame(self, at):
        return self.read("".join(filter(str.isdigit, at)) + ".json")

    def test_frames_follow_the_replay_from_start_to_end(self):
        self.assertGreater(len(self.times), 1)
        chain = [self.frame(at)["snapshot"]["nextReplayT"] for at in self.times]
        self.assertEqual(chain, self.times[1:] + [None])

    def test_frames_are_what_the_http_backend_answers(self):
        forecasts = HistoryForecasts()
        api = HistoryAPI(HistorySource(), forecasts)
        with ThreadingHTTPServer(("127.0.0.1", 0), make_handler(api, forecasts.first_point_ns)) as server:
            server.RequestHandlerClass.log_message = lambda *args: None
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                self.assertEqual(self.times[0], self.get(server, "snapshot", {})["snapshotT"])
                for at in (self.times[0], self.times[len(self.times) // 2], self.times[-1]):
                    for name in ("snapshot", "status", "alerts"):
                        self.assertEqual(self.frame(at)[name], self.get(server, name, {"at": at}), (name, at))
            finally:
                server.shutdown()

    def get(self, server, name, params):
        url = f"http://127.0.0.1:{server.server_port}/api/v1/{name}?{urlencode(params)}"
        with urlopen(url) as response:
            return json.load(response)

    def test_forecasts_and_alerts_are_present(self):
        last = self.frame(self.times[-1])
        self.assertTrue(any(v["forecastS"] is not None for v in self.frame(self.times[0])["snapshot"]["vehicles"]))
        self.assertTrue(last["alerts"])

    def test_site_serves_application_addresses_without_a_404(self):
        with tempfile.TemporaryDirectory() as directory:
            site = Path(directory)
            (site / "index.html").write_text("<!doctype html>app", encoding="utf-8")
            export_site(site)
            for page in ("404.html", "alerts/index.html", "transport/index.html", "scenarios/index.html",
                         "incident/7001/index.html", "incident/7016/index.html"):
                self.assertEqual((site / page).read_text(encoding="utf-8"), "<!doctype html>app", page)
            self.assertTrue((site / "demo-data" / "index.json").is_file())

    def test_refuses_to_publish_without_a_model(self):
        with tempfile.TemporaryDirectory() as directory, self.assertLogs("backend.forecast", "WARNING"):
            with self.assertRaises(ValueError):
                export_demo(Path(directory), model_path=Path(directory) / "missing.json")
            self.assertEqual(list(Path(directory).iterdir()), [])


if __name__ == "__main__":
    unittest.main()
