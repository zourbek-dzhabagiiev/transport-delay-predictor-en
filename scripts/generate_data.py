"""Generate synthetic schedules and telemetry in the dataset format.

Everything here is invented: routes, stop names, identifiers and tracks. The same seed gives
the same files, so the demo, the tests and the saved models refer to one set of data.
"""

import argparse
import csv
from bisect import bisect_right
from datetime import datetime, timedelta
from math import atan2, cos, degrees, exp, pi, radians, sin
from pathlib import Path
from random import Random


DEFAULT_OUTPUT = Path(__file__).resolve().parents[1] / "demo-data"
MARKER = "SYNTHETIC.txt"
SEED = 25
DAYS = {"train": ("2026-03-02", "2026-03-03", "2026-03-04"), "test": ("2026-03-05",), "validate": ("2026-03-06",)}
POINT_WINDOWS = {"train": ("06:30", "10:30"), "test": ("06:30", "10:30"), "validate": ("07:30", "09:00")}
POINT_STEP_S = 300

FIRST_DEPARTURE = "06:00"
LAST_PLANNED = "11:00"
HEADWAY_S = 600
LAYOVER_S = 360
MIN_LAYOVER_S = 240
CRUISE_KMH = 24
DWELL_S = 25
PACKET_S = (12.0, 15.0)
INVALID_GPS_SHARE = 0.02
INCIDENTS_PER_HOUR = 0.3
FIRST_TR_ID = 7001
FIRST_UNIT_ID = 500001
FIRST_STOP_VISIT_ID = 9_000_000_000
METRES_PER_DEGREE = 111_320

# The vehicle of the demo scenarios runs normally and then meets one scripted jam.
DEMO_VEHICLE = str(FIRST_TR_ID)
DEMO_HALT = ("07:36", 270)
DEMO_SLOW = ("07:36", "07:52", 1.8)

ROUTES = (
    # centre lat, centre lon, radius m, stop names
    (55.652, 37.515, 1650, ("Берёзовая роща", "Школа искусств", "Ореховый сад", "Почта", "Лесная аллея",
                            "Каток", "Трамвайное кольцо", "Библиотека", "Яблоневый двор", "Фонтанная площадь",
                            "Поликлиника", "Ветеранов труда", "Речной спуск", "Обсерватория", "Мельница",
                            "Южный рынок", "Часовая башня", "Сиреневый бульвар", "Депо", "Кинотеатр «Маяк»",
                            "Парковый вход", "Солнечная горка")),
    (55.668, 37.566, 1500, ("Вокзальный мост", "Ткацкая фабрика", "Кленовый переулок", "Стадион",
                            "Аптекарский огород", "Дом быта", "Озёрная набережная", "Планетарий",
                            "Рябиновая улица", "Гончарный двор", "Лицей", "Северные ворота", "Музей связи",
                            "Тихий пруд", "Переправа", "Оранжерея", "Хлебозавод", "Двор мастеров",
                            "Смотровая", "Липовый сквер")),
    (55.628, 37.552, 1800, ("Академия", "Вишнёвый проезд", "Бассейн", "Старая пожарная часть",
                            "Заречный квартал", "Картинная галерея", "Дубовая роща", "Молодёжный центр",
                            "Станция юннатов", "Ягодная поляна", "Торговые ряды", "Телефонный узел",
                            "Ключевой ручей", "Новые дома", "Ремесленный колледж", "Ивовый берег",
                            "Колокольный холм", "Спортшкола", "Книжный развал", "Березняк", "Малый театр",
                            "Зелёный тупик", "Окружная", "Мостовики")),
    (55.644, 37.605, 1400, ("Конный двор", "Типография", "Черёмуховый яр", "Детский парк", "Амбулатория",
                            "Фарфоровая", "Маслодельня", "Ратуша", "Садоводы", "Лодочная станция",
                            "Звёздный корпус", "Кузнечная слобода", "Шёлковая", "Голубиная площадь",
                            "Архив", "Полевой стан", "Родниковая", "Конечная «Рассвет»")),
)
VEHICLES_PER_ROUTE = 4


def at_time(date: str, clock: str) -> datetime:
    return datetime.fromisoformat(f"{date} {clock}:00")


def metres(a: tuple, b: tuple) -> float:
    north = (b[0] - a[0]) * METRES_PER_DEGREE
    east = (b[1] - a[1]) * METRES_PER_DEGREE * cos(radians(a[0]))
    return (north * north + east * east) ** 0.5


def offset(point: tuple, north_m: float, east_m: float) -> tuple:
    return (point[0] + north_m / METRES_PER_DEGREE,
            point[1] + east_m / (METRES_PER_DEGREE * cos(radians(point[0]))))


def build_routes(seed: int) -> list[dict]:
    """Stops on an irregular loop; each leg gets the speed its timetable assumes."""
    routes = []
    for number, (lat, lon, radius, names) in enumerate(ROUTES):
        rng = Random(f"{seed}:route:{number}")
        stops = []
        for index, name in enumerate(names):
            angle = 2 * pi * index / len(names)
            stretch = 1 + 0.22 * sin(3 * angle + number) + rng.uniform(-0.04, 0.04)
            point = offset((lat, lon), radius * stretch * sin(angle), radius * 1.25 * stretch * cos(angle))
            stops.append((round(point[0], 7), round(point[1], 7), f"ост. «{name}»"))
        # Legs planned faster than traffic allows are where delays grow.
        plan_speeds = [rng.uniform(20, 29) for _ in stops]
        routes.append({"stops": stops, "plan_speeds": plan_speeds})
    return routes


def planned_visits(route: dict, departure: datetime, last: datetime) -> list[tuple[int, datetime]]:
    """Return (stop index, planned arrival) for every loop until the end of the day."""
    visits = [(0, departure)]
    elapsed = 0.0
    index = 0
    while visits[-1][1] < last:
        previous = route["stops"][index]
        index = (index + 1) % len(route["stops"])
        elapsed += metres(previous, route["stops"][index]) / route["plan_speeds"][index] * 3.6 + DWELL_S
        if index == 1 and len(visits) > 1:
            elapsed += LAYOVER_S
        planned = departure + timedelta(seconds=round(elapsed / 60) * 60)
        visits.append((index, planned))
    return visits


def congestion(zone: dict, leg: int, moment: datetime, date: str) -> float:
    if leg not in zone["legs"]:
        return 1.0
    hours = (moment - at_time(date, "00:00")).total_seconds() / 3600
    return 1 + zone["strength"] * exp(-((hours - zone["peak"]) ** 2))


def drive(route: dict, zone: dict, visits: list, date: str, rng: Random, is_demo: bool) -> tuple[list, list]:
    """Return the actual arrivals and the trajectory as (start, end, from, to) pieces."""
    halts = []
    if is_demo:
        halts.append((at_time(date, DEMO_HALT[0]), DEMO_HALT[1]))
        slow_from, slow_to = at_time(date, DEMO_SLOW[0]), at_time(date, DEMO_SLOW[1])
    else:
        moment = visits[0][1]
        while True:
            moment += timedelta(seconds=rng.expovariate(INCIDENTS_PER_HOUR / 3600))
            if moment >= visits[-1][1]:
                break
            halts.append((moment, rng.uniform(150, 420)))

    stops = route["stops"]
    position = stops[visits[0][0]][:2]
    arrival = visits[0][1] + timedelta(seconds=rng.uniform(-30, 60))
    pieces = [(arrival - timedelta(seconds=180), arrival, position, position)]
    arrivals = [arrival]
    moment = arrival
    for number in range(1, len(visits)):
        index, planned = visits[number]
        previous_planned = visits[number - 1][1]
        delay = (arrivals[-1] - previous_planned).total_seconds()
        dwell = rng.uniform(16, 34) * (0.75 if delay > 90 else 1.0)
        departure = moment + timedelta(seconds=dwell)
        if visits[number - 1][0] == 0 and number > 1:
            departure = max(previous_planned + timedelta(seconds=LAYOVER_S),
                            moment + timedelta(seconds=MIN_LAYOVER_S))
        elif delay < -45:
            departure += timedelta(seconds=-45 - delay)
        pieces.append((moment, departure, position, position))

        target = stops[index][:2]
        factor = rng.lognormvariate(0, 0.12) * congestion(zone, index, departure, date)
        if delay > 90:
            factor *= 0.9
        if is_demo and slow_from <= departure < slow_to:
            factor *= DEMO_SLOW[2]
        travel = metres(position, target) / CRUISE_KMH * 3.6 * factor
        end = departure + timedelta(seconds=travel)
        if halts and halts[0][0] < end:
            _, duration = halts.pop(0)
            share = rng.uniform(0.3, 0.7)
            middle = (position[0] + (target[0] - position[0]) * share,
                      position[1] + (target[1] - position[1]) * share)
            stopped = departure + timedelta(seconds=travel * share)
            resumed = stopped + timedelta(seconds=duration)
            end = resumed + timedelta(seconds=travel * (1 - share))
            pieces += [(departure, stopped, position, middle), (stopped, resumed, middle, middle),
                       (resumed, end, middle, target)]
        else:
            pieces.append((departure, end, position, target))
        position, moment = target, end
        arrivals.append(end)
    return arrivals, pieces


def telemetry(pieces: list, until: datetime, rng: Random):
    """Sample the trajectory like an onboard terminal: jittered period, noise and lost fixes."""
    starts = [piece[0] for piece in pieces]
    moment = starts[0] + timedelta(seconds=rng.uniform(0, PACKET_S[1]))
    end = min(pieces[-1][1], until)
    while moment < end:
        start, finish, a, b = pieces[bisect_right(starts, moment) - 1]
        duration = (finish - start).total_seconds()
        share = (moment - start).total_seconds() / duration if duration else 1.0
        point = (a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share)
        if rng.random() < INVALID_GPS_SHARE:
            yield moment, None
        else:
            point = offset(point, rng.gauss(0, 4), rng.gauss(0, 4))
            length = metres(a, b)
            speed = length / duration * 3.6 * rng.uniform(0.85, 1.15) if length else 0.0
            north, east = (b[0] - a[0]), (b[1] - a[1]) * cos(radians(a[0]))
            heading = degrees(atan2(east, north)) % 360 if length else 0.0
            yield moment, (point, round(speed), round(heading) % 360)
        moment += timedelta(seconds=rng.uniform(*PACKET_S))


def simulate_day(seed: int, date: str, routes: list, first_visit_id: int) -> tuple[list, int]:
    """Return one record per vehicle: its schedule visits, actual arrivals and packets."""
    day_rng = Random(f"{seed}:{date}")
    zones = []
    for route in routes:
        start = day_rng.randrange(len(route["stops"]))
        zones.append({"legs": {(start + step) % len(route["stops"]) for step in range(5)},
                      "strength": day_rng.uniform(0.2, 0.9), "peak": day_rng.uniform(7.5, 9.0)})
    vehicles = []
    visit_id = first_visit_id
    last = at_time(date, LAST_PLANNED)
    for number in range(len(routes) * VEHICLES_PER_ROUTE):
        route_number, order = number % len(routes), number // len(routes)
        route = routes[route_number]
        rng = Random(f"{seed}:{date}:{number}")
        departure = at_time(date, FIRST_DEPARTURE) + timedelta(seconds=order * HEADWAY_S)
        visits = planned_visits(route, departure, last)
        tr_id = str(FIRST_TR_ID + number)
        is_demo = date in DAYS["validate"] and tr_id == DEMO_VEHICLE
        zone = {"legs": set()} if is_demo else zones[route_number]
        arrivals, pieces = drive(route, zone, visits, date, rng, is_demo)
        vehicles.append({
            "tr_id": tr_id,
            "unit_id": FIRST_UNIT_ID + number,
            "visits": [{"id": str(visit_id + i), "planned": planned, "arrived": arrived.replace(microsecond=0),
                        "stop": route["stops"][index]}
                       for i, ((index, planned), arrived) in enumerate(zip(visits, arrivals))],
            "packets": list(telemetry(pieces, last, rng)),
        })
        visit_id += len(visits)
    return vehicles, visit_id


def forecast_points(vehicle: dict, date: str, window: tuple):
    moment, last = at_time(date, window[0]), at_time(date, window[1])
    visits = vehicle["visits"]
    while moment <= last:
        passed = [visit for visit in visits if visit["arrived"] <= moment]
        target = next((visit for visit in visits
                       if 600 < (visit["planned"] - moment).total_seconds() <= 900), None)
        if passed and target:
            latest = max(passed, key=lambda visit: visit["arrived"])
            yield {
                "sample_id": f'{vehicle["tr_id"]}_{int((moment - datetime(1970, 1, 1)).total_seconds())}',
                "tr_id": vehicle["tr_id"],
                "T": str(moment),
                "target_stop_id": target["id"],
                "target_time_begin": str(target["planned"]),
                "cur_dev_s": float((latest["arrived"] - latest["planned"]).total_seconds()),
                "target_delay_s": float((target["arrived"] - target["planned"]).total_seconds()),
            }
        moment += timedelta(seconds=POINT_STEP_S)


def write_csv(path: Path, columns: tuple, rows, delimiter: str = ",") -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as destination:
        writer = csv.DictWriter(destination, columns, delimiter=delimiter, lineterminator="\n",
                                extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


TRAFFIC_COLUMNS = ("packet_id", "tr_id", "unit_id", "event_time", "device_event_id", "location_valid",
                   "gps_time", "lon", "lat", "alt", "speed", "heading", "receive_time", "is_hist_data")
SCHEDULE_COLUMNS = ("tt_action_item_id", "time_begin", "time_fact_begin", "order_date", "manual_fill",
                    "tr_id", "geom", "building_address")
POINT_COLUMNS = ("sample_id", "tr_id", "T", "target_stop_id", "target_time_begin", "cur_dev_s")
LABEL_COLUMNS = (*POINT_COLUMNS, "target_delay_s", "target_class")


def traffic_rows(days: list) -> list[dict]:
    packets = sorted(
        ((moment, vehicle, fix) for vehicles in days for vehicle in vehicles
         for moment, fix in vehicle["packets"]),
        key=lambda item: (item[0], item[1]["tr_id"]),
    )
    rows = []
    for number, (moment, vehicle, fix) in enumerate(packets, 1):
        stamp = moment.isoformat(sep=" ", timespec="microseconds")
        row = {"packet_id": number, "tr_id": vehicle["tr_id"], "unit_id": vehicle["unit_id"],
               "event_time": stamp, "device_event_id": 0, "location_valid": fix is not None,
               "gps_time": stamp, "receive_time": stamp, "is_hist_data": False}
        if fix is not None:
            (lat, lon), speed, heading = fix
            row.update(lat=f"{lat:.7f}", lon=f"{lon:.7f}", alt=150, speed=speed, heading=heading)
        rows.append(row)
    return rows


def schedule_rows(days: list) -> list[dict]:
    return [{
        "tt_action_item_id": visit["id"],
        "time_begin": str(visit["planned"]),
        "time_fact_begin": str(visit["arrived"]),
        "order_date": str(visit["planned"].date()),
        "manual_fill": False,
        "tr_id": vehicle["tr_id"],
        "geom": f'POINT ({visit["stop"][1]} {visit["stop"][0]})',
        "building_address": visit["stop"][2],
    } for vehicles in days for vehicle in vehicles for visit in vehicle["visits"]]


def target_class(delay: float) -> str:
    return "early" if delay < -60 else "late" if delay > 120 else "ontime"


def generate(output: Path, seed: int = SEED) -> dict:
    """Write the three splits and return the number of forecast points in each."""
    if output.exists() and any(output.iterdir()) and not (output / MARKER).is_file():
        raise ValueError(f"{output} is not empty and was not created by this generator")
    output.mkdir(parents=True, exist_ok=True)
    (output / MARKER).write_text(
        f"Synthetic data from scripts/generate_data.py, seed {seed}. Invented routes, stops and tracks.\n",
        encoding="utf-8",
    )
    routes = build_routes(seed)
    visit_id = FIRST_STOP_VISIT_ID
    counts = {}
    for split, dates in DAYS.items():
        days, points = [], []
        for date in dates:
            vehicles, visit_id = simulate_day(seed, date, routes, visit_id)
            days.append(vehicles)
            points += [point for vehicle in vehicles
                       for point in forecast_points(vehicle, date, POINT_WINDOWS[split])]
        points.sort(key=lambda point: (point["tr_id"], point["T"]))
        write_csv(output / split / "traffic.csv", TRAFFIC_COLUMNS, traffic_rows(days))
        if split == "validate":
            columns = tuple(name for name in SCHEDULE_COLUMNS if name != "time_fact_begin")
            write_csv(output / split / "schedule_plan.csv", columns, schedule_rows(days))
            write_csv(output / split / "points.csv", POINT_COLUMNS, points)
            write_csv(output / "sample_submission.csv", ("sample_id", "prediction"),
                      ({"sample_id": p["sample_id"], "prediction": p["cur_dev_s"]} for p in points), ";")
        else:
            write_csv(output / split / "schedule.csv", SCHEDULE_COLUMNS, schedule_rows(days))
            write_csv(output / "labels" / f"labels_{split}.csv", LABEL_COLUMNS,
                      ({**p, "target_class": target_class(p["target_delay_s"])} for p in points))
        counts[split] = len(points)
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--seed", type=int, default=SEED,
                        help="other seeds give other data; the saved models and tests use the default")
    args = parser.parse_args()
    try:
        counts = generate(args.output, args.seed)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Error: {error}\n")
    print(f"{args.output}: forecast points " + ", ".join(f"{name} {count}" for name, count in counts.items()))


if __name__ == "__main__":
    main()
