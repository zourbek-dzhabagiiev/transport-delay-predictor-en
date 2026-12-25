"""Draw the charts for docs/ml.md and print the error breakdown on test."""

import json
from pathlib import Path
from statistics import mean, median

from ml import (
    DELAY_THRESHOLD_S, MODEL_PATH, PROBABILITY_MODEL_PATH, is_alert, predict_delay, predict_probability,
)
from scripts.model_selection import SEGMENT, fit_regression
from scripts.train_regression import FEATURES, load_labeled_rows


IMAGES = Path(__file__).resolve().parents[1] / "docs" / "img"
INK, MUTED, GRID, SURFACE, ACCENT, OTHER = "#0b0b0b", "#52514e", "#e4e3df", "#fcfcfb", "#2a78d6", "#a8a7a1"


def text(x: float, y: float, value, anchor: str = "start", fill: str = MUTED, extra: str = "") -> str:
    return f'<text x="{x:g}" y="{y:g}" text-anchor="{anchor}" fill="{fill}"{extra}>{value}</text>'


def svg(name: str, width: int, height: int, title: str, parts: list) -> None:
    body = "\n".join([
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" '
        f'height="{height}" role="img" aria-label="{title}" '
        'font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="13">',
        f'<rect width="{width}" height="{height}" rx="8" fill="{SURFACE}"/>',
        text(16, 26, title, fill=INK, extra=' font-size="15" font-weight="600"'),
        *parts, "</svg>",
    ])
    (IMAGES / name).write_text(body + "\n", encoding="utf-8")


def mae_chart(rows: list) -> None:
    left, top, step, scale = 250, 50, 34, 370 / max(value for _, value in rows)
    parts = []
    for index, (label, value) in enumerate(rows):
        y, width, last = top + index * step, value * scale, index == len(rows) - 1
        parts.append(text(left - 10, y + 15, label, "end", INK if last else MUTED))
        parts.append(f'<path d="M{left} {y}h{width - 4:.1f}a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H{left}z" '
                     f'fill="{ACCENT if last else OTHER}"/>')
        parts.append(text(left + width + 8, y + 15, f"{value:.1f} s", fill=INK))
    svg("mae.svg", 700, top + len(rows) * step + 8, "MAE on test, seconds (lower is better)", parts)


def forecast_chart(pairs: list) -> None:
    low, high, size, left, top = -120, 600, 480, 70, 50

    def x(value):
        return left + (value - low) / (high - low) * size

    def y(value):
        return top + size - (value - low) / (high - low) * size

    parts = []
    for tick in range(low, high + 1, 120):
        parts.append(f'<path d="M{x(tick):.1f} {top}v{size}M{left} {y(tick):.1f}h{size}" stroke="{GRID}"/>')
        parts.append(text(x(tick), top + size + 20, tick, "middle"))
        parts.append(text(left - 8, y(tick) + 4, tick, "end"))
    parts.append(f'<path d="M{x(low)} {y(low)}L{x(high)} {y(high)}" stroke="{MUTED}" stroke-dasharray="5 4"/>')
    parts.append(f'<g fill="{ACCENT}" fill-opacity="0.45">')
    parts += [f'<circle cx="{x(actual):.1f}" cy="{y(forecast):.1f}" r="3"/>' for actual, forecast in pairs]
    parts.append("</g>")
    parts.append(text(x(high) - 6, y(high) + 18, "forecast = actual", "end"))
    parts.append(text(left + size / 2, top + size + 42, "actual delay, s", "middle", INK))
    parts.append(text(20, top + size / 2, "forecast, s", "middle", INK,
                      f' transform="rotate(-90 20 {top + size / 2:g})"'))
    svg("test-forecast.svg", left + size + 30, top + size + 60, "Forecast against actual delay on test", parts)


def print_groups(title: str, rows: list, value, groups: list, constant: float) -> None:
    print(f"\n{title} | points | model MAE | cur_dev_s MAE | median MAE | model signed error")
    for name, keep in groups:
        chosen = [(row, delay, forecast) for row, delay, forecast in rows if keep(value(row, delay))]
        print(f"{name} | {len(chosen)} | "
              f"{mean(abs(forecast - delay) for _, delay, forecast in chosen):.1f} | "
              f"{mean(abs(float(row['cur_dev_s']) - delay) for row, delay, _ in chosen):.1f} | "
              f"{mean(abs(constant - delay) for _, delay, _ in chosen):.1f} | "
              f"{mean(forecast - delay for _, delay, forecast in chosen):+.1f}")


def main() -> None:
    model = json.loads(MODEL_PATH.read_text(encoding="utf-8"))
    table = json.loads(PROBABILITY_MODEL_PATH.read_text(encoding="utf-8"))
    train, test = load_labeled_rows("train"), load_labeled_rows("test")
    constant = median(delay for _, delay in train)
    linear = {"selected": "median_regression", "regression": fit_regression(train, (*FEATURES, *SEGMENT))}
    rows = [(row, delay, predict_delay(row, model)) for row, delay in test]

    errors = [
        ("Always on schedule", mean(abs(delay) for _, delay in test)),
        ("Current deviation carried over", mean(abs(float(row["cur_dev_s"]) - delay) for row, delay in test)),
        ("Median delay of train", mean(abs(constant - delay) for _, delay in test)),
        ("Linear regression", mean(abs(predict_delay(row, linear) - delay) for row, delay in test)),
        ("CatBoost", mean(abs(forecast - delay) for _, delay, forecast in rows)),
    ]
    mae_chart(errors)
    forecast_chart([(delay, forecast) for _, delay, forecast in rows])
    for label, value in errors:
        print(f"{label}: {value:.2f}")

    print_groups("actual delay, s", rows, lambda row, delay: delay, [
        ("<= 0", lambda v: v <= 0), ("0..60", lambda v: 0 < v <= 60), ("60..120", lambda v: 60 < v <= 120),
        ("120..300", lambda v: 120 < v <= 300), ("> 300", lambda v: v > 300)], constant)
    print_groups("delay change after T, s", rows, lambda row, delay: delay - float(row["cur_dev_s"]), [
        ("fell by > 60", lambda v: v < -60), ("within 60", lambda v: -60 <= v <= 60),
        ("grew by 60..180", lambda v: 60 < v <= 180), ("grew by > 180", lambda v: v > 180)], constant)

    print("\nprobability | points | share actually delayed")
    probabilities = [predict_probability(forecast, table) for _, _, forecast in rows]
    for probability in sorted(set(probabilities)):
        delayed = [delay > DELAY_THRESHOLD_S for (_, delay, _), p in zip(rows, probabilities) if p == probability]
        print(f"{probability:.3f} | {len(delayed)} | {mean(delayed):.3f}")

    alerts = [delay > DELAY_THRESHOLD_S for (_, delay, forecast), p in zip(rows, probabilities)
              if is_alert(forecast, p)]
    late = sum(delay > DELAY_THRESHOLD_S for _, delay in test)
    print(f"\nalerts: {len(alerts)}, of them delayed: {sum(alerts)}, delayed points: {late}")

    print("\nalert if forecast > s | alerts | false | precision | recall")
    for threshold in (150, 120, 90, 60, 30):
        fired = [delay > DELAY_THRESHOLD_S for _, delay, forecast in rows if forecast > threshold]
        print(f"{threshold} | {len(fired)} | {len(fired) - sum(fired)} | {mean(fired):.0%} | {sum(fired) / late:.0%}")
    naive = [delay > DELAY_THRESHOLD_S for row, delay in test if float(row["cur_dev_s"]) > DELAY_THRESHOLD_S]
    print(f"cur_dev_s > {DELAY_THRESHOLD_S}: {len(naive)} alerts, "
          f"precision {mean(naive):.0%}, recall {sum(naive) / late:.0%}")
    missed = [(row, delay) for row, delay, forecast in rows
              if delay > DELAY_THRESHOLD_S and forecast <= DELAY_THRESHOLD_S]
    grew = sum(delay - float(row["cur_dev_s"]) > 60 for row, delay in missed)
    print(f"missed: {len(missed)}, of them delay grew by more than 60 s after T: {grew}")


if __name__ == "__main__":
    main()
