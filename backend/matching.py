"""Match live NDTP telemetry to the planned schedule."""

import argparse
import json
import logging
from pathlib import Path

from backend.ndtp import NDTPHandler, NDTPServer, Telemetry
from ml import DATASET, LiveMatcher, load_schedule, load_units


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
