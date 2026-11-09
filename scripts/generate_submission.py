"""Generate or check the validate CSV with signed delay predictions in seconds."""

import argparse
import csv
import json
from math import isfinite
from pathlib import Path
from tempfile import TemporaryDirectory

from scripts.build_features import DATASET, POINT_FILES, iter_feature_rows
from scripts.train_regression import MODEL_PATH, predict_delay


COLUMNS = ["sample_id", "prediction"]
SUBMISSION_PATH = DATASET.parent / "submission.csv"


def check_submission(path: Path) -> tuple[int, int]:
    with (DATASET / POINT_FILES["validate"]).open(encoding="utf-8", newline="") as source:
        expected_ids = {row["sample_id"] for row in csv.DictReader(source)}

    seen_ids = set()
    negative_count = 0
    with path.open(encoding="utf-8", newline="") as source:
        reader = csv.reader(source, delimiter=";", strict=True)
        if next(reader, None) != COLUMNS:
            raise ValueError("Expected the header sample_id;prediction")
        for row in reader:
            if len(row) != len(COLUMNS):
                raise ValueError(f"Expected two fields on line {reader.line_num}")
            sample_id, value = row
            if sample_id not in expected_ids:
                raise ValueError(f"Unexpected sample_id: {sample_id!r}")
            if sample_id in seen_ids:
                raise ValueError(f"Duplicate sample_id: {sample_id}")
            try:
                prediction = float(value)
            except ValueError:
                raise ValueError(f"Invalid prediction for {sample_id}: {value!r}") from None
            if not isfinite(prediction):
                raise ValueError(f"Non-finite prediction for {sample_id}: {value!r}")
            seen_ids.add(sample_id)
            negative_count += prediction < 0

    missing_ids = expected_ids - seen_ids
    if missing_ids:
        raise ValueError(f"Missing {len(missing_ids)} sample IDs, including {min(missing_ids)}")
    return len(seen_ids), negative_count


def generate_submission(path: Path) -> tuple[int, int]:
    with MODEL_PATH.open(encoding="utf-8") as source:
        model = json.load(source)

    with TemporaryDirectory(dir=path.parent) as directory:
        staged = Path(directory) / path.name
        with staged.open("w", encoding="utf-8", newline="") as destination:
            writer = csv.writer(destination, delimiter=";", lineterminator="\n")
            writer.writerow(COLUMNS)
            writer.writerows(
                (row["sample_id"], predict_delay(row, model))
                for row in iter_feature_rows("validate")
            )
        counts = check_submission(staged)
        staged.replace(path)
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=SUBMISSION_PATH, help="Path to the CSV")
    parser.add_argument("--check", action="store_true", help="Check an existing CSV")
    args = parser.parse_args()

    try:
        if args.check:
            count, negative_count = check_submission(args.output)
        else:
            count, negative_count = generate_submission(args.output)
    except (OSError, ValueError, csv.Error) as error:
        parser.exit(1, f"Error: {error}\n")

    print(f"{args.output}: {count} valid predictions, {negative_count} negative")


if __name__ == "__main__":
    main()
