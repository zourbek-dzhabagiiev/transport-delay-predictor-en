"""Compare two delay baselines on the labeled test split."""

import csv
from statistics import mean

from ml import DATASET, POINT_FILES


TEST_LABELS = DATASET / POINT_FILES["test"]


def main() -> None:
    zero_errors = []
    current_deviation_errors = []

    with TEST_LABELS.open(encoding="utf-8", newline="") as labels:
        for row in csv.DictReader(labels):
            current_deviation = float(row["cur_dev_s"])
            actual_delay = float(row["target_delay_s"])
            zero_errors.append(abs(actual_delay))
            current_deviation_errors.append(abs(actual_delay - current_deviation))

    print(f"Test samples: {len(zero_errors)}")
    print(f"MAE (prediction = 0): {mean(zero_errors):.2f} s")
    print(f"MAE (prediction = cur_dev_s): {mean(current_deviation_errors):.2f} s")


if __name__ == "__main__":
    main()
