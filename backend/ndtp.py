"""TCP receiver for NDTP 6.2 telemetry from the project emulator."""

import argparse
import json
import logging
import struct
from dataclasses import asdict, dataclass
from socketserver import StreamRequestHandler, ThreadingTCPServer
from typing import BinaryIO, Iterator


NPL = struct.Struct("<HHH2sBIH")
NPH = struct.Struct("<HHHI")
CONNECTION_REQUEST = struct.Struct("<HHHIII")
NAV_CELL = struct.Struct("<BBIIIBBHHHHHBB")
LOGGER = logging.getLogger("ndtp")


class ProtocolError(ValueError):
    pass


@dataclass(frozen=True)
class Telemetry:
    unit_id: int
    timestamp: int
    lat: float
    lon: float
    location_valid: bool
    speed_kmh: int
    heading_deg: int


def crc16_modbus(data: bytes) -> int:
    crc = 0xFFFF
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = (crc >> 1) ^ (0xA001 if crc & 1 else 0)
    return crc


def read_exact(stream: BinaryIO, size: int, *, allow_eof: bool = False) -> bytes:
    data = bytearray()
    while len(data) < size:
        chunk = stream.read(size - len(data))
        if not chunk:
            if not data and allow_eof:
                return b""
            raise ProtocolError("truncated NDTP frame")
        data.extend(chunk)
    return bytes(data)


def read_telemetry(stream: BinaryIO) -> Iterator[Telemetry]:
    connected_unit = None
    while header := read_exact(stream, NPL.size, allow_eof=True):
        signature, size, flags, crc, frame_type, unit_id, _ = NPL.unpack(header)
        if signature != 0x7E7E or flags != 0 or frame_type != 2 or size < NPH.size:
            raise ProtocolError("invalid NPL header")
        payload = read_exact(stream, size)
        if crc16_modbus(payload) != int.from_bytes(crc, "big"):
            raise ProtocolError("NDTP CRC mismatch")
        service_id, message_type, flags, _ = NPH.unpack_from(payload)
        if flags != 1:
            raise ProtocolError("expected NPH request")
        body = payload[NPH.size:]

        if connected_unit is None:
            if (service_id, message_type) != (0, 100) or len(body) != CONNECTION_REQUEST.size:
                raise ProtocolError("expected NDTP connection request")
            high, low, flags, peer, _, _ = CONNECTION_REQUEST.unpack(body)
            if (high, low, flags) != (6, 2, 0) or peer != unit_id or unit_id > 0x7FFFFFFF:
                raise ProtocolError("invalid NDTP connection request")
            connected_unit = unit_id
            LOGGER.info("Handshake accepted: unit_id=%d", unit_id)
            continue

        if (service_id, message_type) != (1, 101) or unit_id != connected_unit:
            raise ProtocolError("expected realtime data from the connected device")
        yield decode_navigation(unit_id, body)


def decode_navigation(unit_id: int, body: bytes) -> Telemetry:
    # The emulator puts Nav00 first, so later sensor cells need no decoding.
    if len(body) < NAV_CELL.size or body[:2] != b"\x00\x00":
        raise ProtocolError("missing first G6CellNav00 cell")
    _, _, timestamp, lon, lat, gps_flags, _, speed, _, course, *_ = NAV_CELL.unpack_from(body)
    return Telemetry(
        unit_id=unit_id,
        timestamp=timestamp,
        lat=(lat if gps_flags & 0x20 else -lat) / 1e7,
        lon=(lon if gps_flags & 0x40 else -lon) / 1e7,
        location_valid=bool(gps_flags & 0x80),
        speed_kmh=speed,
        heading_deg=course,
    )


class NDTPHandler(StreamRequestHandler):
    def handle(self) -> None:
        try:
            for event in read_telemetry(self.rfile):
                self.on_event(event)
        except (ProtocolError, ConnectionError) as error:
            LOGGER.warning("Connection %s closed: %s", self.client_address, error)

    def on_event(self, event: Telemetry) -> None:
        print(json.dumps(asdict(event)), flush=True)


class NDTPServer(ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=9201)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    with NDTPServer((args.host, args.port), NDTPHandler) as server:
        LOGGER.info("Listening on %s:%d", *server.server_address)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
