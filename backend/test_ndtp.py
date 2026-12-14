import io
import unittest

from backend.ndtp import ProtocolError, Telemetry, read_telemetry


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
