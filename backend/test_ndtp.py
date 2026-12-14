import io
import socket
import threading
import unittest

from backend.ndtp import NDTPHandler, NDTPServer, ProtocolError, Telemetry, read_telemetry
from scripts.replay_ndtp import handshake, realtime


# Frames built for the synthetic demo unit 500001 (north latitude, west longitude, invalid GPS).
HANDSHAKE = bytes.fromhex(
    "7e7e1c00000071c40221a1070000000000640001000000000006000200000021a107000000000000000000"
)
REALTIME = bytes.fromhex(
    "7e7e26000000e9070221a107000000010065000100010000000000bb0b1c6b318c8216072cdb20200025000000d700000000000000"
)
EXPECTED = Telemetry(500001, 1797000123, 55.1234567, -37.7654321, False, 37, 215)


class ShortReads(io.BytesIO):
    def read(self, size=-1):
        return super().read(min(size, 3))


class NDTPTest(unittest.TestCase):
    def test_frames_in_one_stream_with_and_without_short_reads(self):
        data = HANDSHAKE + REALTIME + REALTIME
        for stream_type in (io.BytesIO, ShortReads):
            with self.subTest(stream=stream_type):
                self.assertEqual(list(read_telemetry(stream_type(data))), [EXPECTED, EXPECTED])

    def test_eof_inside_header_or_payload_is_an_error(self):
        for frame in (REALTIME[:14], REALTIME[:-1]):
            with self.subTest(length=len(frame)):
                with self.assertRaisesRegex(ProtocolError, "truncated"):
                    list(read_telemetry(ShortReads(HANDSHAKE + frame)))

    def test_bad_crc_does_not_yield_telemetry(self):
        damaged = REALTIME[:-1] + bytes([REALTIME[-1] ^ 1])
        with self.assertRaisesRegex(ProtocolError, "CRC mismatch"):
            next(read_telemetry(io.BytesIO(HANDSHAKE + damaged)))

    def test_realtime_requires_matching_handshake(self):
        with self.assertRaisesRegex(ProtocolError, "connection request"):
            next(read_telemetry(io.BytesIO(REALTIME)))
        other_device = REALTIME[:9] + b"\x01" + REALTIME[10:]
        with self.assertRaisesRegex(ProtocolError, "connected device"):
            next(read_telemetry(io.BytesIO(HANDSHAKE + other_device)))

    def test_impossible_coordinates_are_dropped_and_the_stream_continues(self):
        bad = [Telemetry(7, 1000, lat, lon, True, 0, 0)
               for lat, lon in ((429.4967295, 37.0), (55.0, 429.4967295), (-90.5, 37.0), (55.0, -180.5))]
        edge = Telemetry(7, 1001, 90.0, -180.0, True, 0, 0)

        with self.assertLogs("ndtp", "WARNING") as logs:
            self.assertEqual(decode([*bad, edge], now=1000), [edge])
        self.assertEqual(len(logs.output), len(bad))

    def test_packet_from_the_future_is_dropped_but_recorded_past_is_kept(self):
        recorded = Telemetry(7, 1000, 55.0, 37.0, True, 0, 0)
        clock_skew = Telemetry(7, 1_000_000 + 300, 55.0, 37.0, True, 0, 0)
        future = Telemetry(7, 1_000_000 + 301, 55.0, 37.0, True, 0, 0)
        year_2100 = Telemetry(7, 4_102_444_800, 55.0, 37.0, True, 0, 0)

        with self.assertLogs("ndtp", "WARNING"):
            self.assertEqual(decode([year_2100, recorded, future, clock_skew], now=1_000_000),
                             [recorded, clock_skew])


def decode(events, now):
    data = handshake(7) + b"".join(realtime(event, i) for i, event in enumerate(events, 1))
    return list(read_telemetry(io.BytesIO(data), clock=lambda: now))


class QuietHandler(NDTPHandler):
    timeout = 0.2

    def on_event(self, event):
        pass


class NDTPServerTest(unittest.TestCase):
    def serve(self, handler, **options):
        server = NDTPServer(("127.0.0.1", 0), handler, **options)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return server

    def connect(self, server):
        client = socket.create_connection(server.server_address, timeout=5)
        self.addCleanup(client.close)
        return client

    def test_silent_connection_is_closed(self):
        self.assertGreater(NDTPHandler.timeout, 0)
        server = self.serve(QuietHandler)

        with self.assertLogs("ndtp", "WARNING") as logs:
            self.assertEqual(self.connect(server).recv(1), b"")
        self.assertIn("timed out", logs.output[0])

    def test_connections_over_the_limit_are_refused_until_one_is_freed(self):
        class Patient(QuietHandler):
            timeout = 5

        server = self.serve(Patient, max_connections=1)
        first = self.connect(server)
        with self.assertLogs("ndtp", "WARNING"):
            self.assertEqual(self.connect(server).recv(1), b"")

        first.close()
        for thread in threading.enumerate():
            if "process_request_thread" in thread.name:
                thread.join(5)
        third = self.connect(server)
        third.settimeout(0.3)
        with self.assertRaises(TimeoutError):
            third.recv(1)


if __name__ == "__main__":
    unittest.main()
