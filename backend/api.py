"""Serve read-only HTTP snapshots of the recorded transport telemetry."""

import argparse
import json
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

from backend.forecast import HistoryForecasts
from backend.history import HistorySource, format_timestamp_ns
from scripts.build_features import parse_timestamp_ns


def replay_time(value: str) -> int:
    if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?", value):
        raise ValueError("Expected YYYY-MM-DD HH:MM:SS with optional fractional seconds")
    return parse_timestamp_ns(value)


class HistoryAPI:
    def __init__(self, history: HistorySource, forecasts: HistoryForecasts):
        self.history = history
        self.forecasts = forecasts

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
                "patterns": [],
                "reason": None,
                "problemSegment": None,
                "recommendation": None,
                "devHistory": [],
                "route": [],
            }
            forecast = self.forecasts.at(tr_id, at_ns)
            if forecast is not None:
                vehicle.update(forecast)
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
            "connection": "online",
            "source": "history",
            "lastUpdateAt": format_timestamp_ns(at_ns),
            **self.forecasts.offline_evaluation(),
        }


def make_handler(api: HistoryAPI, default_at_ns: int):
    endpoints = {"/api/v1/snapshot": api.snapshot, "/api/v1/status": api.status}

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            url = urlsplit(self.path)
            endpoint = endpoints.get(url.path)
            if endpoint is None:
                self.send_json(404, {"error": "Unknown endpoint"})
                return

            at_ns = default_at_ns
            params = parse_qs(url.query, keep_blank_values=True)
            if params:
                try:
                    if set(params) != {"at"} or len(params["at"]) != 1:
                        raise ValueError("Expected one at parameter")
                    at_ns = replay_time(params["at"][0])
                except ValueError as error:
                    self.send_json(400, {"error": str(error)})
                    return

            self.send_json(200, endpoint(at_ns))

        def send_json(self, status: int, payload: dict) -> None:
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
    args = parser.parse_args()

    forecasts = HistoryForecasts()
    api = HistoryAPI(HistorySource(), forecasts)
    at_ns = args.at if args.at is not None else forecasts.first_point_ns
    handler = make_handler(api, at_ns)
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"History API at http://127.0.0.1:{server.server_port}/api/v1", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
