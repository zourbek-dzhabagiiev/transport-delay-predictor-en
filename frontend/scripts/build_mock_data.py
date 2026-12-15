#!/usr/bin/env python3
"""Собирает мок-данные для фронтенда из синтетических данных (scripts/generate_data.py в корне).

Запуск (из папки frontend):
    python3 scripts/build_mock_data.py [путь/к/demo-data]

Что делает:
  * берёт validate/points.csv, validate/traffic.csv, validate/schedule_plan.csv;
  * для каждого ТС находит последнюю известную позицию (lat/lon/курс/скорость)
    на момент SNAPSHOT_T, целевую остановку и маршрут (последовательность остановок);
  * пишет src/data/mock/snapshot.json и src/data/mock/alerts.json.

ВАЖНО: прогноз модели здесь ИМИТАЦИЯ (см. mock_forecast). Настоящие фактические
задержки validate нам не выдаются и здесь не используются. Когда появится
ML-модуль, mockApi заменяется на реальный API (см. src/data/index.ts).
"""
import csv
import json
import math
import re
import sys
from collections import defaultdict
from pathlib import Path

DATASET = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / "demo-data"
OUT = Path(__file__).resolve().parents[1] / "src" / "data" / "mock"
SNAPSHOT_T = "2026-03-06 07:45:00"  # «сейчас» для демо-экрана


def mock_forecast(tr_id: int, cur_dev_s: float) -> float:
    """Детерминированная имитация прогноза: текущая задержка + смещение по tr_id."""
    return round(cur_dev_s + ((tr_id * 7919) % 300) - 90, 1)


def near_route(stops, planned_at: str, window_min: int = 45):
    """Остановки ТС в окне ±window_min минут от целевой (весь дневной маршрут слишком длинный для карты)."""
    from datetime import datetime, timedelta
    fmt = "%Y-%m-%d %H:%M:%S"
    center = datetime.strptime(planned_at[:19], fmt)
    lo, hi = center - timedelta(minutes=window_min), center + timedelta(minutes=window_min)
    return [{"lon": x, "lat": y, "address": a or "Адрес не указан"}
            for t, x, y, a in sorted(stops) if lo <= datetime.strptime(t[:19], fmt) <= hi]


def explain(forecast_s, speed_kmh, hist, route, target_address):
    """Правила «причина / паттерн / рекомендация» по признакам телеметрии (ИМИТАЦИЯ до появления ML-модуля).
    Используются только признаки из CSV (скорость, динамика отклонения), без дверей и светофоров, их в данных нет."""
    patterns = []
    if len(hist) >= 3 and hist[-1] > hist[-3] + 30:
        patterns.append("Растущая задержка")
    if speed_kmh is not None and speed_kmh < 10:
        patterns.append("Низкая скорость")
    if forecast_s < -60:
        patterns.append("Опережение графика")
    reason = ", ".join(p.lower() for p in patterns).capitalize() if patterns else "Выраженных признаков задержки нет"
    idx = next((i for i, r in enumerate(route) if r["address"] == target_address), -1)
    segment = f'{route[idx - 1]["address"]} – {route[idx]["address"]}' if idx > 0 else None
    if forecast_s > 300:
        rec = "Выпустите резервное ТС или скорректируйте интервал на следующей остановке."
    elif forecast_s > 120:
        rec = "Понаблюдайте за ТС: при росте отставания скорректируйте интервал."
    elif forecast_s < -60:
        rec = "ТС идёт раньше графика: придержите его на остановке."
    else:
        rec = "Действий не требуется."
    probability = round(1 / (1 + math.exp(-(forecast_s - 120) / 90)), 2)  # вероятность опоздания > 120 с
    return patterns, reason, segment, rec, probability


def parse_point(geom: str):
    m = re.match(r"POINT \(([-\d.]+) ([-\d.]+)\)", geom or "")
    return (float(m.group(1)), float(m.group(2))) if m else None


def main() -> None:
    points = list(csv.DictReader(open(DATASET / "validate" / "points.csv", encoding="utf-8")))
    stops = {r["tt_action_item_id"]: r for r in csv.DictReader(open(DATASET / "validate" / "schedule_plan.csv", encoding="utf-8"))}

    by_vehicle = defaultdict(list)
    for p in points:
        by_vehicle[p["tr_id"]].append(p)

    # последний ВАЛИДНЫЙ GPS-пакет каждого ТС не позже SNAPSHOT_T (анти-утечка: только event_time <= T)
    last_fix = {}
    with open(DATASET / "validate" / "traffic.csv", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["event_time"] > SNAPSHOT_T or row["location_valid"] != "True" or not row["lat"]:
                continue
            cur = last_fix.get(row["tr_id"])
            if cur is None or row["event_time"] > cur["event_time"]:
                last_fix[row["tr_id"]] = row

    routes = defaultdict(list)
    for s in stops.values():
        xy = parse_point(s["geom"])
        if xy:
            routes[s["tr_id"]].append((s["time_begin"], xy[0], xy[1], s["building_address"]))

    vehicles = []
    for tr_id, pts in by_vehicle.items():
        pts.sort(key=lambda p: p["T"])
        upto = [p for p in pts if p["T"] <= SNAPSHOT_T] or pts[:1]
        cur = upto[-1]
        stop = stops[cur["target_stop_id"]]
        stop_xy = parse_point(stop["geom"])
        fix = last_fix.get(tr_id)
        cur_dev = float(cur["cur_dev_s"])
        route = near_route(routes[tr_id], cur["target_time_begin"])
        hist_vals = [float(p["cur_dev_s"]) for p in upto[-8:]]
        forecast = mock_forecast(int(tr_id), cur_dev)
        speed = float(fix["speed"]) if fix and fix["speed"] else None
        patterns, reason, segment, rec, prob = explain(forecast, speed, hist_vals, route, stop["building_address"] or "Адрес не указан")
        vehicles.append({
            "trId": int(tr_id),
            "pointT": cur["T"],
            "locationValid": fix is not None,
            "lat": float(fix["lat"]) if fix else None,
            "lon": float(fix["lon"]) if fix else None,
            "heading": float(fix["heading"]) if fix and fix["heading"] else None,
            "speedKmh": float(fix["speed"]) if fix and fix["speed"] else None,
            "lastFixAt": fix["event_time"] if fix else None,
            "curDevS": cur_dev,
            "forecastS": forecast,
            "probability": prob,
            "patterns": patterns,
            "reason": reason,
            "problemSegment": segment,
            "recommendation": rec,
            "target": {
                "stopId": cur["target_stop_id"],
                "address": stop["building_address"] or "Адрес не указан",
                "lon": stop_xy[0] if stop_xy else None,
                "lat": stop_xy[1] if stop_xy else None,
                "plannedAt": cur["target_time_begin"],
            },
            "devHistory": [{"t": p["T"], "devS": float(p["cur_dev_s"])} for p in upto[-8:]],
            "route": route,
        })

    alerts = []
    prev = {}
    for p in sorted(points, key=lambda x: x["T"]):
        dev = float(p["cur_dev_s"])
        forecast = mock_forecast(int(p["tr_id"]), dev)
        last_dev = prev.get(p["tr_id"])
        prev[p["tr_id"]] = dev
        pats = []
        if last_dev is not None and dev > last_dev + 30:
            pats.append("Растущая задержка")
        if forecast > 300:
            pats.append("Длительное отставание")
        if forecast < -60:
            pats.append("Опережение графика")
        alerts.append({
            "pattern": pats[0] if pats else "",
            "id": p["sample_id"],
            "trId": int(p["tr_id"]),
            "t": p["T"],
            "targetAddress": stops[p["target_stop_id"]]["building_address"] or "Адрес не указан",
            "curDevS": dev,
            "forecastS": forecast,
        })
    alerts.sort(key=lambda a: a["t"], reverse=True)

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "snapshot.json").write_text(json.dumps({"snapshotT": SNAPSHOT_T, "isMock": True, "vehicles": vehicles}, ensure_ascii=False, indent=1), encoding="utf-8")
    (OUT / "alerts.json").write_text(json.dumps({"isMock": True, "alerts": alerts}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"vehicles={len(vehicles)} alerts={len(alerts)} -> {OUT}")


if __name__ == "__main__":
    main()
