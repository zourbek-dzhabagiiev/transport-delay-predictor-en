"""Explain an alert with the model inputs and GPS observations available at time T."""

from bisect import bisect_left, bisect_right
from operator import attrgetter

from ml.features import NS_PER_SECOND, format_timestamp_ns
from ml.matching import MAX_PASS_AGE_S, RECENT_PASSES, deviation_features, detect_passes
from ml.models import contributions, is_alert


GROWTH_S = 60
IDLE_S = 60
SLOW_KMH = 8
OVERDUE_S = 120
MIN_EFFECT_S = 5


def empty_explanation() -> dict:
    return {"patterns": [], "factors": [], "reason": None, "problemSegment": None,
            "problemPath": None, "recommendation": None}


def duration(seconds: float) -> str:
    minutes, rest = divmod(round(abs(seconds)), 60)
    if not minutes:
        return f"{rest} s"
    return f"{minutes} min {rest} s" if rest else f"{minutes} min"


def deviation(seconds: float) -> str:
    sign = "+" if seconds > 0 else "−" if seconds < 0 else ""
    return sign + duration(seconds)


FACTOR_LABELS = {
    "cur_dev_s": lambda v: f"Deviation at the last stop {deviation(v)}",
    "median_dev_s": lambda v: f"Median deviation at recent stops {deviation(v)}",
    "dev_age_s": lambda v: f"Last stop passed {duration(v)} ago",
    "overdue_s": lambda v: (f"The next stop was due {duration(v)} ago"
                            if v else "No planned stops are overdue"),
    "mean_speed_kmh": lambda v: f"Average speed over 5 minutes {round(v)} km/h",
    "idle_s": lambda v: f"Standing still in the last 5 minutes: {duration(v)}",
    "gps_age_s": lambda v: f"Last valid GPS fix received {duration(v)} ago",
    "seg_stops": lambda v: f"Planned stops ahead, including the target stop: {round(v)}",
    "seg_dist_m": lambda v: f"{v / 1000:.1f} km to the target stop on the timetable",
    "seg_max_gap_s": lambda v: f"Longest planned leg ahead: {duration(v)}",
    "seg_speed_kmh": lambda v: f"Timetable speed on this stretch {round(v)} km/h",
}


def factors(row: dict, model: dict, delay_s: float) -> list[dict]:
    """Show how much each observation moves the forecast away from the model's typical case."""
    effects = contributions(row, model)
    if not effects:
        return []
    items = []
    for name, effect in effects.items():
        if name in FACTOR_LABELS and abs(round(effect)) >= MIN_EFFECT_S:
            items.append({"label": FACTOR_LABELS[name](float(row[name])), "effectS": round(effect)})
    items.sort(key=lambda item: -abs(item["effectS"]))
    base = round(delay_s) - sum(item["effectS"] for item in items)
    return [*items, {"label": "Other: baseline, horizon and combined effect of the inputs", "effectS": base}]


def name(stop) -> str:
    if stop.address:
        return f"“{stop.address}”"
    return f"stop without an address (planned at {format_timestamp_ns(stop.planned_ns)[11:16]})"


def point(lat: float, lon: float) -> dict:
    return {"lat": lat, "lon": lon}


def worst_growth(passes: list):
    """Return the consecutive pair of recent passes where the delay grew the most."""
    recent = passes[-RECENT_PASSES:]
    pairs = [
        ((second_at - second.planned_ns - first_at + first.planned_ns) / NS_PER_SECOND,
         (first, first_at), (second, second_at))
        for (first, first_at), (second, second_at) in zip(recent, recent[1:])
        # Out of plan order means GPS matched another visit of the same place.
        if second.planned_ns > first.planned_ns
    ]
    worst = max(pairs, key=lambda pair: pair[0], default=None)
    return worst if worst and worst[0] >= GROWTH_S else None


def explain(delay_s, probability, row: dict, model: dict,
            stops: tuple, fixes: list, at_ns: int, radius_m: float) -> dict:
    """Fixes must be sorted; anything after at_ns is ignored."""
    result = empty_explanation()
    if not is_alert(delay_s, probability):
        return result

    passes = [
        (stop, passed_ns) for stop, passed_ns in detect_passes(stops, fixes, at_ns, radius_m)
        if at_ns - passed_ns <= MAX_PASS_AGE_S * NS_PER_SECOND
    ]
    features = deviation_features(stops, passes, at_ns) or {}
    growth = worst_growth(passes)
    idle_s, speed = row.get("idle_s"), row.get("mean_speed_kmh")
    patterns, facts = [], []

    pending = None
    if features.get("overdue_s", 0) >= OVERDUE_S:
        pending = [stop for stop in stops if stop.planned_ns <= at_ns][-1]
        patterns.append("Planned stop not passed")
        facts.append(f"GPS has not recorded a pass: {name(pending)}, "
                     f"planned {duration(features['overdue_s'])} ago.")
    if growth:
        increase, (first, first_at), (second, second_at) = growth
        patterns.append("Growing delay")
        facts.append(
            f"GPS shows the deviation grew from {deviation((first_at - first.planned_ns) / NS_PER_SECOND)} "
            f"to {deviation((second_at - second.planned_ns) / NS_PER_SECOND)} "
            f"between {name(first)} and {name(second)}."
        )
    if idle_s is not None and idle_s >= IDLE_S:
        patterns.append("Standing still")
        facts.append(f"The vehicle stood still for {duration(idle_s)} in the last 5 minutes.")
    if speed is not None and speed <= SLOW_KMH:
        patterns.append("Low speed")
        facts.append(f"Average speed over 5 minutes was {round(speed)} km/h.")

    if growth:
        _, (first, first_at), (second, second_at) = growth
        time_of = attrgetter("at_ns")
        driven = fixes[bisect_left(fixes, first_at, key=time_of):bisect_right(fixes, second_at, key=time_of)]
        result["problemSegment"] = f"{name(first)} – {name(second)}"
        result["problemPath"] = [point(fix.lat, fix.lon) for fix in driven]
    elif pending:
        last = passes[-1][0]
        result["problemSegment"] = f"{name(last)} – {name(pending)}"
        result["problemPath"] = [point(last.lat, last.lon), point(pending.lat, pending.lon)]

    if pending or (idle_s is not None and idle_s >= IDLE_S):
        advice = "You can contact the driver and ask what is holding the vehicle up."
    elif growth:
        advice = "You can check traffic on the highlighted segment and warn the driver."
    else:
        advice = ("You can keep the vehicle under watch and, if the delay persists, "
                  "consider adjusting the headway.")

    return {**result, "patterns": patterns, "factors": factors(row, model, delay_s),
            "reason": " ".join(facts) or None, "recommendation": advice}
