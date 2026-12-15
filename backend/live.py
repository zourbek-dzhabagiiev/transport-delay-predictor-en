"""Turn NDTP events into live snapshots, forecasts and alerts."""

import logging
import threading
import time
from bisect import bisect_left, insort
from dataclasses import replace
from operator import attrgetter
from pathlib import Path
from typing import Callable, Optional

from backend.alerts import alert_record
from backend.ndtp import NDTPHandler, Telemetry
from ml import (
    DATASET, DEFAULT_RADIUS_M, LIVE_MODEL_PATH, LIVE_PROBABILITY_MODEL_PATH, NS_PER_SECOND, WINDOW_S,
    LiveMatcher, TelemetrySample, build_features, empty_explanation, explain, format_timestamp_ns,
    load_live_models, load_schedule, load_units, parse_timestamp_ns, predict, route_view,
    segment_features, what_if,
)


# Silence is measured on the server clock: replayed tracks carry old packet times.
MAX_SILENCE_S = 120
DEFAULT_SPEED = 10.0
LOGGER = logging.getLogger("live")


class ScheduleClock:
    """Move packet times onto the schedule date: the emulator stamps them with its own clock."""

    def __init__(self, start_s: int, speed: float = DEFAULT_SPEED):
        self._start_s = start_s
        self._speed = speed
        self._first_s = None
        self._lock = threading.Lock()

    def __call__(self, timestamp: int) -> int:
        with self._lock:
            if self._first_s is None:
                self._first_s = timestamp
            return self._start_s + round((timestamp - self._first_s) * self._speed)


class LiveSource:
    def __init__(self, dataset_dir: Path = DATASET, model_path: Path = LIVE_MODEL_PATH,
                 probability_model_path: Path = LIVE_PROBABILITY_MODEL_PATH, clock=time.monotonic,
                 shift: Optional[Callable[[int], int]] = None):
        self._models = None
        self._evaluation = {}
        radius_m = DEFAULT_RADIUS_M
        try:
            model, probability_model, radius_m, self._evaluation = load_live_models(model_path, probability_model_path)
            self._models = model, probability_model
        except (OSError, ValueError, KeyError, TypeError, AttributeError, IndexError, OverflowError) as error:
            LOGGER.warning("Live forecast model unavailable: %s", error)
        self._units = load_units(dataset_dir / "validate" / "traffic.csv")
        self._shift = shift
        self._matcher = LiveMatcher(
            self._units,
            load_schedule(dataset_dir / "validate" / "schedule_plan.csv"),
            radius_m,
        )
        self._clock = clock
        self._lock = threading.Lock()
        self._samples = {}
        self._vehicles = {}
        self._alerts = {}

    def observe(self, event: Telemetry) -> dict:
        with self._lock:
            if self._shift is not None and event.unit_id in self._units:
                event = replace(event, timestamp=self._shift(event.timestamp))
            state = self._matcher.observe(event)
            if state["trId"] is None:
                return state
            at_ns = state["T"] * NS_PER_SECOND
            event_ns = event.timestamp * NS_PER_SECOND
            samples = self._samples.setdefault(event.unit_id, [])
            insort(samples, TelemetrySample(event_ns, event.location_valid, float(event.speed_kmh)),
                   key=attrgetter("event_time_ns"))
            del samples[:bisect_left(samples, at_ns - WINDOW_S * NS_PER_SECOND,
                                     key=attrgetter("event_time_ns"))]

            previous = self._vehicles.get(state["trId"], {})
            packet = event if event_ns == at_ns else previous["packet"]
            last_fix_ns = previous.get("last_fix_ns")
            if event.location_valid:
                last_fix_ns = max(last_fix_ns or event_ns, event_ns)
            forecast, inputs = self._forecast(state, samples, event.unit_id)
            self._vehicles[state["trId"]] = {
                "at_ns": at_ns, "packet": packet, "last_fix_ns": last_fix_ns,
                "state": state, "forecast": forecast, "inputs": inputs, "heard_at": self._clock(), "unit_id": event.unit_id,
            }
            self._record_alert(state["trId"], at_ns, forecast)
            return state

    def _forecast(self, state: dict, samples: list, unit_id: int) -> tuple[dict, Optional[tuple]]:
        """Return the vehicle forecast fields and, when it succeeded, the model inputs behind it."""
        features = state.get("features")
        forecast = {
            "curDevS": features["cur_dev_s"] if features else None,
            "forecastS": None, "probability": None, "target": None, "horizonS": None,
            "liveStatus": state["status"],
            **empty_explanation(),
        }
        if state["status"] != "ready" or self._models is None:
            return forecast, None
        model, probability_model = self._models
        at_ns = state["T"] * NS_PER_SECOND
        # A broken calculation must not stop telemetry, so the vehicle goes on without it.
        try:
            stops = self._matcher.stops(state["trId"])
            row = {**features, "horizon_s": state["horizonS"], **vars(build_features(at_ns, samples)),
                   **segment_features(stops, features["cur_dev_s"], at_ns, state["targetPlannedNs"])}
            delay, probability = predict(row, model, probability_model)
        except Exception:
            LOGGER.exception("Live forecast failed for stop %s", state["targetStopId"])
            return forecast, None
        try:
            explanation = explain(delay, probability, row, model,
                                  *self._matcher.track(unit_id, state["trId"]),
                                  at_ns, self._matcher.radius_m)
        except Exception:
            LOGGER.exception("Live explanation failed for stop %s", state["targetStopId"])
            explanation = empty_explanation()
        return ({
            **forecast,
            **explanation,
            "forecastS": delay,
            "probability": probability,
            "horizonS": state["horizonS"],
            "target": {
                "stopId": state["targetStopId"],
                "address": state["targetAddress"] or "Адрес не указан",
                "lat": state["targetLat"],
                "lon": state["targetLon"],
                "plannedAt": format_timestamp_ns(state["targetPlannedNs"]),
            },
        }, (row, stops, at_ns, state["targetPlannedNs"]))

    def what_if(self, tr_id: str, changes: dict) -> Optional[dict]:
        with self._lock:
            entry = self._vehicles.get(tr_id)
        if entry is None or entry["inputs"] is None or self._silent(entry):
            return None
        row, stops, at_ns, target_ns = entry["inputs"]
        return {"pointT": format_timestamp_ns(at_ns), "target": entry["forecast"]["target"],
                **what_if(row, changes, *self._models, stops, at_ns, target_ns)}

    def _record_alert(self, tr_id: str, at_ns: int, forecast: dict) -> None:
        record = alert_record(tr_id, {**forecast, "pointT": format_timestamp_ns(at_ns)})
        if record is None:
            return
        # History replays the same visits, so live ids need their own namespace.
        alert_id = f'live:{record["id"]}'
        planned_ns = parse_timestamp_ns(forecast["target"]["plannedAt"])
        self._alerts.setdefault(alert_id, (planned_ns, {**record, "id": alert_id}))

    def snapshot(self) -> dict:
        with self._lock:
            vehicles = [self._vehicle(tr_id, entry) for tr_id, entry in sorted(self._vehicles.items())]
            latest_ns = max((entry["at_ns"] for entry in self._vehicles.values()), default=None)
        return {
            "snapshotT": format_timestamp_ns(latest_ns) if latest_ns is not None else "",
            "nextReplayT": None,
            "isMock": False,
            "vehicles": vehicles,
        }

    def _silent(self, entry: dict) -> bool:
        return self._clock() - entry["heard_at"] > MAX_SILENCE_S

    def _vehicle(self, tr_id: str, entry: dict) -> dict:
        packet = entry["packet"]
        valid = packet.location_valid
        forecast = entry["forecast"]
        if self._silent(entry):
            forecast = {**forecast, "forecastS": None, "probability": None,
                        "target": None, "horizonS": None, "liveStatus": "no_signal",
                        **empty_explanation()}
        return {
            "trId": int(tr_id),
            "pointT": format_timestamp_ns(entry["at_ns"]),
            "locationValid": valid,
            "lat": packet.lat if valid else None,
            "lon": packet.lon if valid else None,
            "heading": packet.heading_deg if valid else None,
            "speedKmh": packet.speed_kmh if valid else None,
            "lastFixAt": (format_timestamp_ns(entry["last_fix_ns"])
                          if entry["last_fix_ns"] is not None else None),
            **route_view(
                *self._matcher.track(entry["unit_id"], tr_id), entry["at_ns"], self._matcher.radius_m,
                entry["state"].get("targetStopId"), forecast["forecastS"],
            ),
            **forecast,
        }

    def alerts(self) -> list[dict]:
        with self._lock:
            return [
                {**record, "active": self._vehicles[str(record["trId"])]["at_ns"] < planned_ns}
                for planned_ns, record in reversed(self._alerts.values())
            ]

    def status(self) -> dict:
        with self._lock:
            entries = list(self._vehicles.values())
        if self._models is None:
            connection = "modelDown"
        elif all(self._silent(entry) for entry in entries):
            connection = "offline"
        else:
            connection = "online"
        latest_ns = max((entry["at_ns"] for entry in entries), default=None)
        evaluation = self._evaluation
        return {
            "connection": connection,
            "source": "emulator",
            "lastUpdateAt": format_timestamp_ns(latest_ns) if latest_ns is not None else "",
            "maeS": evaluation.get("mae_s"),
            "baselineMaeS": evaluation.get("baseline_mae_s"),
            "maeScope": "offline" if evaluation else None,
            "maeSplit": evaluation.get("split"),
            "maeSampleCount": evaluation.get("sample_count"),
        }


class LiveHandler(NDTPHandler):
    def on_event(self, event: Telemetry) -> None:
        state = self.server.live.observe(event)
        if state["trId"] is None:
            LOGGER.warning("Ignoring unknown unit_id=%d", event.unit_id)
