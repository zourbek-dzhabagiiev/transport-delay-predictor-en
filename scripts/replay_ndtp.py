"""Send one vehicle's recorded track to the NDTP receiver."""

import argparse
import csv
import socket
import time
from pathlib import Path

from backend.ndtp import CONNECTION_REQUEST, NAV_CELL, NPH, NPL, Telemetry, crc16_modbus
from ml import DATASET, NS_PER_SECOND, parse_timestamp_ns
from scripts.generate_data import DEMO_VEHICLE


# The demo track: from the start of the synthetic day to the scripted jam.
DEMO_FROM = "2026-03-06 06:00:00"
DEMO_UNTIL = "2026-03-06 07:45:00"


def frame(unit_id: int, service_id: int, message_type: int, body: bytes, request_id: int) -> bytes:
    payload = NPH.pack(service_id, message_type, 1, request_id) + body
    crc = int.from_bytes(crc16_modbus(payload).to_bytes(2, "big"), "little")
    return NPL.pack(0x7E7E, len(payload), 0, crc.to_bytes(2, "little"), 2, unit_id, 0) + payload


def handshake(unit_id: int) -> bytes:
    return frame(unit_id, 0, 100, CONNECTION_REQUEST.pack(6, 2, 0, unit_id, 0, 0), 0)


def realtime(event: Telemetry, request_id: int) -> bytes:
    flags = (
        (0x20 if event.lat >= 0 else 0)
        | (0x40 if event.lon >= 0 else 0)
        | (0x80 if event.location_valid else 0)
    )
    body = NAV_CELL.pack(
        0, 0, event.timestamp, round(abs(event.lon) * 1e7), round(abs(event.lat) * 1e7),
        flags, 0, event.speed_kmh, 0, event.heading_deg, 0, 0, 0, 0,
    )
    return frame(event.unit_id, 1, 101, body, request_id)


def load_track(path: Path, tr_id: str, start_ns: int, end_ns: int) -> list[Telemetry]:
    track = []
    with path.open(encoding="utf-8", newline="") as source:
        for row in csv.DictReader(source):
            at_ns = parse_timestamp_ns(row["event_time"])
            if row["tr_id"] != tr_id or not start_ns <= at_ns <= end_ns:
                continue
            valid = row["location_valid"] == "True" and bool(row["lat"] and row["lon"])
            track.append(Telemetry(
                unit_id=int(row["unit_id"]),
                timestamp=at_ns // NS_PER_SECOND,
                lat=float(row["lat"]) if valid else 0.0,
                lon=float(row["lon"]) if valid else 0.0,
                location_valid=valid,
                speed_kmh=round(float(row["speed"] or 0)),
                heading_deg=round(float(row["heading"] or 0)),
            ))
    return sorted(track, key=lambda event: event.timestamp)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--vehicle", default=DEMO_VEHICLE)
    parser.add_argument("--from", dest="start", default=DEMO_FROM, type=parse_timestamp_ns)
    parser.add_argument("--until", default=DEMO_UNTIL, type=parse_timestamp_ns)
    parser.add_argument("--traffic", type=Path, default=DATASET / "validate" / "traffic.csv")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=9201)
    parser.add_argument("--delay-s", type=float, default=0.0, help="pause between packets")
    args = parser.parse_args()

    track = load_track(args.traffic, args.vehicle, args.start, args.until)
    if not track:
        parser.error("no packets for this vehicle and interval")
    with socket.create_connection((args.host, args.port)) as connection:
        connection.sendall(handshake(track[0].unit_id))
        for request_id, event in enumerate(track, 1):
            connection.sendall(realtime(event, request_id))
            time.sleep(args.delay_s)
    print(f"Sent {len(track)} packets for vehicle {args.vehicle}, unit {track[0].unit_id}")


if __name__ == "__main__":
    main()
