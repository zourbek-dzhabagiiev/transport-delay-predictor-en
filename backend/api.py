"""Serve read-only HTTP snapshots of recorded history and of the live NDTP stream."""

import argparse
import json
import logging
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Optional
from urllib.parse import parse_qs, urlsplit

from backend.alerts import HistoryAlerts
from backend.forecast import HistoryForecasts
from backend.history import HistorySource, format_timestamp_ns
from backend.live import LiveHandler, LiveSource
from backend.ndtp import NDTPServer
from ml import (
    LIVE_MODEL_PATH, LIVE_PROBABILITY_MODEL_PATH, MODEL_PATH, PROBABILITY_MODEL_PATH,
    empty_explanation, parse_timestamp_ns,
)


def replay_time(value: str) -> int:
    if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?", value):
        raise ValueError("Expected YYYY-MM-DD HH:MM:SS with optional fractional seconds")
    return parse_timestamp_ns(value)


class HistoryAPI:
    def __init__(self, history: HistorySource, forecasts: HistoryForecasts):
        self.history = history
        self.forecasts = forecasts
        self._alerts = HistoryAlerts(history, forecasts)

    def alerts(self, at_ns: int) -> list[dict]:
        return self._alerts.at(at_ns)

    def snapshot(self, at_ns: int) -> dict:
        vehicles = []
        for tr_id, packet in self.history.snapshot(at_ns).items():
            vehicle = {
                "trId": int(tr_id),
                "locationValid": packet.location_valid,
                "lat": packet.lat,
                "lon": packet.lon,
                "heading": packet.heading,
                "speedKmh": packet.speed_kmh,
                "lastFixAt": self.history.last_fix_at(tr_id, at_ns),
                "pointT": None,
                "curDevS": None,
                "forecastS": None,
                "target": None,
                "horizonS": None,
                "probability": None,
                **empty_explanation(),
            }
            forecast = self.forecasts.at(tr_id, at_ns)
            if forecast is not None:
                vehicle.update(forecast)
            vehicle.update(self.forecasts.route(tr_id, at_ns, forecast))
            vehicles.append(vehicle)
        next_at_ns = self.forecasts.next_point_ns(at_ns)
        return {
            "snapshotT": format_timestamp_ns(at_ns),
            "nextReplayT": format_timestamp_ns(next_at_ns) if next_at_ns is not None else None,
            "isMock": False,
            "vehicles": vehicles,
        }

    def status(self, at_ns: int) -> dict:
        return {
            "connection": "online" if self.forecasts.available else "modelDown",
            "source": "history",
            "lastUpdateAt": format_timestamp_ns(at_ns),
            **self.forecasts.offline_evaluation(),
        }


def make_handler(api: HistoryAPI, default_at_ns: int, live: Optional[LiveSource] = None):
    endpoints = {"/api/v1/snapshot": api.snapshot, "/api/v1/status": api.status, "/api/v1/alerts": api.alerts}
    live_endpoints = {} if live is None else {
        "/api/v1/snapshot": live.snapshot, "/api/v1/status": live.status, "/api/v1/alerts": live.alerts,
    }

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            url = urlsplit(self.path)
            endpoint = endpoints.get(url.path)
            if endpoint is None:
                self.send_json(404, {"error": "Unknown endpoint"})
                return

            at_ns = default_at_ns
            params = parse_qs(url.query, keep_blank_values=True)
            try:
                if set(params) - {"at", "source"} or any(len(values) != 1 for values in params.values()):
                    raise ValueError("Expected at most one at and one source parameter")
                source = params.get("source", ["history"])[0]
                if source == "emulator":
                    if "at" in params or url.path not in live_endpoints:
                        raise ValueError("The emulator source serves only the current state")
                elif source != "history":
                    raise ValueError("source must be history or emulator")
                elif "at" in params:
                    at_ns = replay_time(params["at"][0])
            except ValueError as error:
                self.send_json(400, {"error": str(error)})
                return

            self.send_json(200, live_endpoints[url.path]() if source == "emulator" else endpoint(at_ns))

        def send_json(self, status: int, payload: dict | list) -> None:
            body = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    return Handler


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--at", type=replay_time, help="default snapshot time (first forecast point if omitted)")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--model-path", type=Path, default=MODEL_PATH)
    parser.add_argument("--probability-model-path", type=Path, default=PROBABILITY_MODEL_PATH)
    parser.add_argument("--live-model-path", type=Path, default=LIVE_MODEL_PATH)
    parser.add_argument("--live-probability-model-path", type=Path, default=LIVE_PROBABILITY_MODEL_PATH)
    parser.add_argument("--ndtp-host", default="127.0.0.1")
    parser.add_argument("--ndtp-port", type=int, default=9201)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    forecasts = HistoryForecasts(model_path=args.model_path, probability_model_path=args.probability_model_path)
    api = HistoryAPI(HistorySource(), forecasts)
    at_ns = args.at if args.at is not None else forecasts.first_point_ns
    live = LiveSource(model_path=args.live_model_path,
                      probability_model_path=args.live_probability_model_path)
    handler = make_handler(api, at_ns, live)
    with NDTPServer((args.ndtp_host, args.ndtp_port), LiveHandler) as receiver:
        receiver.live = live
        threading.Thread(target=receiver.serve_forever, daemon=True).start()
        try:
            with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
                print(f"API at http://127.0.0.1:{server.server_port}/api/v1, "
                      f"NDTP at {args.ndtp_host}:{receiver.server_address[1]}", flush=True)
                server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            receiver.shutdown()


if __name__ == "__main__":
    main()
