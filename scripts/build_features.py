"""Build offline motion features from telemetry available at a forecast point."""

import argparse
import csv
import sys
from collections import defaultdict
from dataclasses import asdict, dataclass, fields
from datetime import datetime
from itertools import groupby
from math import isfinite
from operator import attrgetter
from pathlib import Path
from statistics import mean, median
from typing import Iterable, Iterator, Optional


DATASET = Path(__file__).resolve().parents[1] / "dataset"
POINT_FILES = {
    "train": "labels/labels_train.csv",
    "test": "labels/labels_test.csv",
    "validate": "validate/points.csv",
}
POINT_COLUMNS = ("sample_id", "tr_id", "T", "target_stop_id", "target_time_begin", "cur_dev_s")
WINDOW_S = 300
IDLE_SPEED_KMH = 2
MAX_OBSERVED_GAP_S = 30
NS_PER_SECOND = 1_000_000_000
EPOCH = datetime(1970, 1, 1)


@dataclass(frozen=True)
class TelemetrySample:
    event_time_ns: int
    gps_valid: bool
    speed_kmh: Optional[float]


@dataclass(frozen=True)
class MotionFeatures:
    mean_speed_kmh: Optional[float]
    idle_s: Optional[float]
    gps_age_s: Optional[float]


def build_features(at_ns: int, samples: Iterable[TelemetrySample]) -> MotionFeatures:
    """Use one vehicle's packets in the closed five-minute window ending at at_ns."""
    start_ns = at_ns - WINDOW_S * NS_PER_SECOND
    event_time = attrgetter("event_time_ns")
    window = sorted(
        (sample for sample in samples if start_ns <= sample.event_time_ns <= at_ns),
        key=event_time,
    )
    speeds = []
    idle_s = None
    last_gps_at = None
    previous_at, previous_speed = start_ns, None

    for observed_at, packets in groupby(window, key=event_time):
        valid_packets = [packet for packet in packets if packet.gps_valid]
        if valid_packets:
            last_gps_at = observed_at
        observed_speeds = [
            packet.speed_kmh
            for packet in valid_packets
            if packet.speed_kmh is not None
            and isfinite(packet.speed_kmh)
            and packet.speed_kmh >= 0
        ]
        speed = median(observed_speeds) if observed_speeds else None
        if speed is not None:
            speeds.append(speed)
        if previous_speed is not None and speed is not None:
            gap_s = (observed_at - previous_at) / NS_PER_SECOND
            if gap_s <= MAX_OBSERVED_GAP_S:
                if idle_s is None:
                    idle_s = 0.0
                if max(previous_speed, speed) <= IDLE_SPEED_KMH:
                    idle_s += gap_s
        previous_at, previous_speed = observed_at, speed

    return MotionFeatures(
        mean_speed_kmh=mean(speeds) if speeds else None,
        idle_s=idle_s,
        gps_age_s=(at_ns - last_gps_at) / NS_PER_SECOND if last_gps_at is not None else None,
    )


def parse_timestamp_ns(value: str) -> int:
    """Parse a dataset timestamp on its shared clock, preserving fractional digits."""
    whole, _, fraction = value.partition(".")
    elapsed = datetime.fromisoformat(whole) - EPOCH
    seconds = elapsed.days * 86400 + elapsed.seconds
    return seconds * NS_PER_SECOND + int(fraction.ljust(9, "0"))


def iter_feature_rows(split: str, dataset_dir: Path = DATASET) -> Iterator[dict]:
    """Yield one row per input point in input order, without labels or schedule facts."""
    with (dataset_dir / POINT_FILES[split]).open(encoding="utf-8", newline="") as source:
        points = [{column: row[column] for column in POINT_COLUMNS} for row in csv.DictReader(source)]

    vehicle_ids = {point["tr_id"] for point in points}
    samples_by_vehicle = defaultdict(list)
    with (dataset_dir / split / "traffic.csv").open(encoding="utf-8", newline="") as source:
        for row in csv.DictReader(source):
            if row["tr_id"] in vehicle_ids:
                gps_valid = row["location_valid"] == "True" and bool(row["lat"] and row["lon"])
                samples_by_vehicle[row["tr_id"]].append(
                    TelemetrySample(
                        event_time_ns=parse_timestamp_ns(row["event_time"]),
                        gps_valid=gps_valid,
                        speed_kmh=float(row["speed"]) if gps_valid and row["speed"] else None,
                    )
                )

    for point in points:
        at_ns = parse_timestamp_ns(point["T"])
        target_ns = parse_timestamp_ns(point["target_time_begin"])
        horizon_s = (target_ns - at_ns) / NS_PER_SECOND
        motion = build_features(at_ns, samples_by_vehicle[point["tr_id"]])
        yield {**point, "horizon_s": horizon_s, **asdict(motion)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("split", choices=POINT_FILES)
    args = parser.parse_args()
    columns = (*POINT_COLUMNS, "horizon_s", *(field.name for field in fields(MotionFeatures)))
    writer = csv.DictWriter(sys.stdout, fieldnames=columns, lineterminator="\n")
    writer.writeheader()
    writer.writerows(iter_feature_rows(args.split))


if __name__ == "__main__":
    main()
