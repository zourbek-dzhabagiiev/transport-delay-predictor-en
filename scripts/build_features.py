"""Print the motion features of one dataset split as CSV."""

import argparse
import csv
import sys
from dataclasses import fields

from ml import POINT_COLUMNS, POINT_FILES, MotionFeatures, iter_feature_rows


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("split", choices=POINT_FILES)
    args = parser.parse_args()
    columns = (*POINT_COLUMNS, "horizon_s", *(field.name for field in fields(MotionFeatures)))
    writer = csv.DictWriter(sys.stdout, fieldnames=columns, lineterminator="\n")
    writer.writeheader()
    writer.writerows(iter_feature_rows(args.split))


if __name__ == "__main__":
    main()
