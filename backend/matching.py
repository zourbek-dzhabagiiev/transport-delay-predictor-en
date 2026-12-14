"""Match live NDTP telemetry to the planned schedule."""

import argparse
import csv
import json
import logging
import threading
from bisect import bisect_left, bisect_right, insort
from collections import defaultdict
from dataclasses import dataclass
from math import cos, hypot, radians
from pathlib import Path
from statistics import median
from typing import Optional

from backend.ndtp import NDTPHandler, NDTPServer, Telemetry
from scripts.build_features import DATASET, NS_PER_SECOND, parse_timestamp_ns


MATCH_WINDOW_NS = 600 * NS_PER_SECOND
MAX_GPS_AGE_NS = 120 * NS_PER_SECOND
MAX_PASS_AGE_S = 1800
# The median deviation uses the last passes, which can be hours apart around a layover.
TRACK_RETENTION_NS = 6 * 3600 * NS_PER_SECOND
RECENT_PASSES = 5
METRES_PER_DEGREE = 111_320
DEFAULT_RADIUS_M = 50


@dataclass(frozen=True)
class Stop:
    stop_id: str
    planned_ns: int
    lat: float
    lon: float
    address: str


@dataclass(frozen=True, order=True)
class Fix:
    at_ns: int
    lat: float
    lon: float


def load_schedule(path: Path) -> dict[str, tuple[Stop, ...]]:
    """Read planned arrivals only; recorded arrival facts are never loaded."""
    stops = defaultdict(list)
    with path.open(encoding="utf-8", newline="") as source:
        for row in csv.DictReader(source):
            lon, lat = row["geom"].removeprefix("POINT (").removesuffix(")").split()
            stops[row["tr_id"]].append(Stop(
                row["tt_action_item_id"], parse_timestamp_ns(row["time_begin"]),
                float(lat), float(lon), row["building_address"],
            ))
    return {
        tr_id: tuple(sorted(entries, key=lambda stop: stop.planned_ns))
        for tr_id, entries in stops.items()
    }


def load_units(path: Path) -> dict[int, str]:
    with path.open(encoding="utf-8", newline="") as source:
        return {int(row["unit_id"]): row["tr_id"] for row in csv.DictReader(source)}


def distance_m(stop: Stop, fix: Fix) -> float:
    return METRES_PER_DEGREE * hypot(
        stop.lat - fix.lat, (stop.lon - fix.lon) * cos(radians(stop.lat))
    )


def detect_passes(stops: tuple, fixes: list, at_ns: int, radius_m: float) -> list[tuple[Stop, int]]:
    """Return (stop, passed_ns) in passing order, using fixes up to at_ns."""
    passes = []
    for stop in stops:
        if stop.planned_ns - MATCH_WINDOW_NS > at_ns:
            break
        start = bisect_left(fixes, stop.planned_ns - MATCH_WINDOW_NS, key=lambda fix: fix.at_ns)
        end = bisect_right(
            fixes, min(at_ns, stop.planned_ns + MATCH_WINDOW_NS), key=lambda fix: fix.at_ns
        )
        closest = None
        # Only the first approach counts: a later return to the same place is another trip.
        for fix in fixes[start:end]:
            distance = distance_m(stop, fix)
            if distance <= radius_m:
                if closest is None or distance < closest[0]:
                    closest = distance, fix.at_ns
            elif closest is not None:
                break
        if closest is not None:
            passes.append((stop, closest[1]))
    passes.sort(key=lambda item: item[1])
    return passes


def deviation_features(stops: tuple, passes: list, at_ns: int) -> Optional[dict]:
    if not passes:
        return None
    deviations = [(passed_ns - stop.planned_ns) / NS_PER_SECOND for stop, passed_ns in passes]
    last_stop, passed_ns = passes[-1]
    due = [stop for stop in stops if stop.planned_ns <= at_ns]
    pending = due[-1] if due and due[-1].planned_ns > last_stop.planned_ns else None
    return {
        "cur_dev_s": deviations[-1],
        "median_dev_s": median(deviations[-RECENT_PASSES:]),
        "dev_age_s": (at_ns - passed_ns) / NS_PER_SECOND,
        "overdue_s": (at_ns - pending.planned_ns) / NS_PER_SECOND if pending else 0.0,
    }


def target_stop_at(stops: tuple, at_ns: int) -> Optional[Stop]:
    for stop in stops:
        horizon_s = (stop.planned_ns - at_ns) / NS_PER_SECOND
        if 600 < horizon_s <= 900:
            return stop
    return None


class LiveMatcher:
    """Keep each device's track and describe it at its newest packet time."""

    def __init__(self, units: dict, schedule: dict, radius_m: float = DEFAULT_RADIUS_M):
        self._units = units
        self._schedule = schedule
        self._radius_m = radius_m
        self._fixes = defaultdict(list)
        self._latest = {}
        self._lock = threading.Lock()

    def observe(self, event: Telemetry) -> dict:
        tr_id = self._units.get(event.unit_id)
        if tr_id is None:
            return {"unitId": event.unit_id, "trId": None, "status": "unknown_unit"}
        with self._lock:
            fixes = self._fixes[event.unit_id]
            event_ns = event.timestamp * NS_PER_SECOND
            if event.location_valid:
                insort(fixes, Fix(event_ns, event.lat, event.lon))
            at_ns = max(self._latest.get(event.unit_id, event_ns), event_ns)
            self._latest[event.unit_id] = at_ns
            del fixes[:bisect_left(fixes, at_ns - TRACK_RETENTION_NS, key=lambda fix: fix.at_ns)]
            return {"unitId": event.unit_id, "trId": tr_id, **self._state(tr_id, fixes, at_ns)}

    @property
    def radius_m(self) -> float:
        return self._radius_m

    def track(self, unit_id: int, tr_id: str) -> tuple[tuple, list]:
        with self._lock:
            return self._schedule.get(tr_id, ()), list(self._fixes[unit_id])

    def _state(self, tr_id: str, fixes: list, at_ns: int) -> dict:
        state = {"T": at_ns // NS_PER_SECOND}
        if not fixes or at_ns - fixes[-1].at_ns > MAX_GPS_AGE_NS:
            return {**state, "status": "stale_gps"}
        stops = self._schedule.get(tr_id, ())
        passes = detect_passes(stops, fixes, at_ns, self._radius_m)
        features = deviation_features(stops, passes, at_ns)
        # A pass from an earlier shift says nothing about the current deviation.
        if features is None or features["dev_age_s"] > MAX_PASS_AGE_S:
            return {**state, "status": "no_passed_stop"}
        state.update(lastStopId=passes[-1][0].stop_id, features=features)
        target = target_stop_at(stops, at_ns)
        if target is None:
            return {**state, "status": "no_target"}
        return {
            **state,
            "status": "ready",
            "targetStopId": target.stop_id,
            "targetAddress": target.address,
            "targetLat": target.lat,
            "targetLon": target.lon,
            "targetPlannedNs": target.planned_ns,
            "horizonS": (target.planned_ns - at_ns) / NS_PER_SECOND,
        }


class MatchingHandler(NDTPHandler):
    def on_event(self, event: Telemetry) -> None:
        print(json.dumps(self.server.matcher.observe(event), ensure_ascii=False), flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=9201)
    parser.add_argument("--traffic", type=Path, default=DATASET / "validate" / "traffic.csv",
                        help="source of the unit_id to tr_id mapping")
    parser.add_argument("--schedule", type=Path, default=DATASET / "validate" / "schedule_plan.csv")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    matcher = LiveMatcher(load_units(args.traffic), load_schedule(args.schedule))
    with NDTPServer((args.host, args.port), MatchingHandler) as server:
        server.matcher = matcher
        logging.getLogger("matching").info("Listening on %s:%d", *server.server_address)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
