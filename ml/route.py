"""Describe the planned stops around time T and the deviations GPS observed on them."""

from bisect import bisect_left, bisect_right
from operator import attrgetter
from typing import Optional

from ml.features import NS_PER_SECOND, format_timestamp_ns
from ml.matching import MATCH_WINDOW_NS, MAX_PASS_AGE_S, detect_passes


# A vehicle has hundreds of planned stops a day, so only the ones around T are served.
ROUTE_WINDOW_NS = 1200 * NS_PER_SECOND
COORDINATE_DIGITS = 5


def in_plan_order(passes: list) -> list:
    """Drop matches of another visit to the same place, which would draw false spikes."""
    closest = {}
    for stop, passed_ns in passes:
        best = closest.get(passed_ns)
        if best is None or abs(passed_ns - stop.planned_ns) < abs(passed_ns - best.planned_ns):
            closest[passed_ns] = stop
    ordered = [(stop, passed_ns) for passed_ns, stop in closest.items()]
    # A stop planned later than the one passed after it was not really passed yet.
    kept = [current for current, following in zip(ordered, ordered[1:])
            if current[0].planned_ns <= following[0].planned_ns]
    return kept + ordered[-1:]


def route_view(stops: tuple, fixes: list, at_ns: int, radius_m: float,
               target_stop_id: Optional[str] = None, forecast_s: Optional[float] = None) -> dict:
    """Fixes must be sorted; anything after at_ns is ignored."""
    planned = attrgetter("planned_ns")
    oldest_ns = at_ns - MAX_PASS_AGE_S * NS_PER_SECOND
    recent = stops[bisect_left(stops, oldest_ns - MATCH_WINDOW_NS, key=planned):]
    passes = in_plan_order([
        (stop, passed_ns) for stop, passed_ns in detect_passes(recent, fixes, at_ns, radius_m)
        if passed_ns >= oldest_ns
    ])
    window = stops[bisect_left(stops, at_ns - ROUTE_WINDOW_NS, key=planned):
                   bisect_right(stops, at_ns + ROUTE_WINDOW_NS, key=planned)]

    deviations = {stop.stop_id: (passed_ns - stop.planned_ns) / NS_PER_SECOND for stop, passed_ns in passes}
    target = next((index for index, stop in enumerate(window) if stop.stop_id == target_stop_id), None)
    ahead = range(0)
    if target is not None and forecast_s is not None:
        if passes:
            first = bisect_right(window, passes[-1][0].planned_ns, key=planned)
        else:
            first = bisect_left(window, at_ns, key=planned)
        ahead = range(first, target + 1)

    route = []
    for index, stop in enumerate(window):
        item = {"lat": round(stop.lat, COORDINATE_DIGITS), "lon": round(stop.lon, COORDINATE_DIGITS),
                "address": stop.address}
        if index in ahead:
            item.update(delayS=round(forecast_s), forecast=True)
        elif stop.stop_id in deviations:
            item["delayS"] = round(deviations[stop.stop_id])
        route.append(item)
    history = [{"t": format_timestamp_ns(passed_ns // NS_PER_SECOND * NS_PER_SECOND),
                "devS": round(deviations[stop.stop_id])} for stop, passed_ns in passes]
    return {"route": route, "devHistory": history}
