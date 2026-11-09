"""Replay recorded vehicle positions using the dataset's event clock."""

import argparse
import csv
import json
from bisect import bisect_right
from collections import defaultdict
from dataclasses import asdict, dataclass
from datetime import timedelta
from math import isfinite
from pathlib import Path
from typing import Optional

from scripts.build_features import DATASET, EPOCH, NS_PER_SECOND, parse_timestamp_ns


DEFAULT_TRAFFIC = DATASET / "validate" / "traffic.csv"


@dataclass(frozen=True)
class TelemetryPacket:
    tr_id: str
    event_time: str
    location_valid: bool
    lat: Optional[float]
    lon: Optional[float]
    speed_kmh: Optional[float]
    heading: Optional[float]


def optional_number(value: str) -> Optional[float]:
    number = float(value) if value else None
    return number if number is not None and isfinite(number) else None


class HistorySource:
    """Index packets once and return the latest available packet per vehicle."""

    def __init__(self, traffic_path: Path = DEFAULT_TRAFFIC):
        packets_by_vehicle = defaultdict(list)
        with traffic_path.open(encoding="utf-8", newline="") as source:
            for row in csv.DictReader(source):
                lat = optional_number(row["lat"])
                lon = optional_number(row["lon"])
                gps_valid = row["location_valid"] == "True" and lat is not None and lon is not None
                packet = TelemetryPacket(
                    tr_id=row["tr_id"],
                    event_time=row["event_time"],
                    location_valid=gps_valid,
                    lat=lat if gps_valid else None,
                    lon=lon if gps_valid else None,
                    speed_kmh=optional_number(row["speed"]) if gps_valid else None,
                    heading=optional_number(row["heading"]) if gps_valid else None,
                )
                packets_by_vehicle[packet.tr_id].append(
                    (parse_timestamp_ns(packet.event_time), packet)
                )

        self._by_vehicle = {}
        self._fixes_by_vehicle = {}
        for tr_id, entries in sorted(packets_by_vehicle.items()):
            entries.sort(key=lambda entry: entry[0])
            times, packets = zip(*entries)
            self._by_vehicle[tr_id] = times, packets
            fixes = [(at, packet.event_time) for at, packet in entries if packet.location_valid]
            if fixes:
                self._fixes_by_vehicle[tr_id] = tuple(zip(*fixes))

    def snapshot(self, at_ns: int) -> dict[str, TelemetryPacket]:
        """Return packets with event_time <= at_ns, including ties at the cutoff."""
        vehicles = {}
        for tr_id, (times, packets) in self._by_vehicle.items():
            end = bisect_right(times, at_ns)
            if end:
                vehicles[tr_id] = packets[end - 1]
        return vehicles

    def last_fix_at(self, tr_id: str, at_ns: int) -> Optional[str]:
        times, timestamps = self._fixes_by_vehicle.get(tr_id, ((), ()))
        end = bisect_right(times, at_ns)
        return timestamps[end - 1] if end else None


def format_timestamp_ns(at_ns: int) -> str:
    seconds, fraction = divmod(at_ns, NS_PER_SECOND)
    whole = (EPOCH + timedelta(seconds=seconds)).isoformat(sep=" ")
    return f"{whole}.{fraction:09d}" if fraction else whole


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--traffic", type=Path, default=DEFAULT_TRAFFIC)
    parser.add_argument("--at", required=True, type=parse_timestamp_ns, help="initial dataset timestamp")
    parser.add_argument("--step-s", type=int, default=300, help="seconds between snapshots")
    parser.add_argument("--steps", type=int, default=1, help="number of snapshots to print")
    parser.add_argument("--vehicle", help="print only this vehicle from each snapshot")
    args = parser.parse_args()
    if args.step_s < 1 or args.steps < 1:
        parser.error("--step-s and --steps must be positive")

    history = HistorySource(args.traffic)
    for step in range(args.steps):
        at_ns = args.at + step * args.step_s * NS_PER_SECOND
        packets = history.snapshot(at_ns)
        if args.vehicle is not None:
            packet = packets.get(args.vehicle)
            packets = {args.vehicle: packet} if packet is not None else {}
        print(json.dumps({
            "T": format_timestamp_ns(at_ns),
            "vehicles": [asdict(packet) for packet in packets.values()],
        }))


if __name__ == "__main__":
    main()
