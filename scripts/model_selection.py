"""Fit candidate delay predictors and compare them by cross-validation on train."""

import json
from pathlib import Path
from statistics import mean, median
from tempfile import TemporaryDirectory

from ml import feature_value, predict_delay


FOLDS = 5
DEPTHS = (4, 6)
ITERATIONS = (300, 1000)
LEARNING_RATE = 0.03
REFERENCE_ROWS = 150
SEGMENT = ("seg_stops", "seg_dist_m", "seg_max_gap_s", "seg_speed_kmh")


def fill_values(rows: list, names: tuple) -> dict:
    return {name: median(float(row[name]) for row, _ in rows if row[name] is not None) for name in names}


def inputs(rows: list, names, fills: dict) -> list:
    return [[feature_value(row, name, fills) for name in names] for row, _ in rows]


def fit_regression(rows: list, names: tuple) -> dict:
    from sklearn.linear_model import QuantileRegressor

    fills = fill_values(rows, names)
    regression = QuantileRegressor(quantile=0.5, alpha=0, solver="highs")
    regression.fit(inputs(rows, names, fills), [delay for _, delay in rows])
    return {
        "intercept": float(regression.intercept_),
        "coefficients": dict(zip(names, regression.coef_.tolist())),
        "fill_values": fills,
    }


def fit_catboost(rows: list, names: tuple, depth: int, iterations: int) -> dict:
    """Train CatBoost and export its trees for the standard-library inference."""
    from catboost import CatBoostRegressor

    fills = fill_values(rows, names)
    features = inputs(rows, names, fills)
    regressor = CatBoostRegressor(
        loss_function="MAE", depth=depth, iterations=iterations, learning_rate=LEARNING_RATE,
        random_seed=0, verbose=False, allow_writing_files=False,
    )
    regressor.fit(features, [delay for _, delay in rows])
    with TemporaryDirectory() as directory:
        path = Path(directory) / "model.json"
        regressor.save_model(str(path), format="json")
        exported = json.loads(path.read_text(encoding="utf-8"))
    scale, (bias,) = exported["scale_and_bias"]
    reference = features[::max(len(features) // REFERENCE_ROWS, 1)]
    return {
        "selected": "catboost",
        "catboost": {
            "features": list(names),
            "fill_values": fills,
            "scale": scale,
            "bias": bias,
            "trees": [{
                "splits": [[split["float_feature_index"], split["border"]] for split in tree["splits"]],
                "leaves": [round(value, 6) for value in tree["leaf_values"]],
            } for tree in exported["oblivious_trees"]],
        },
        "reference": {"rows": reference, "predictions": regressor.predict(reference).tolist()},
    }


def candidates(feature_sets: dict) -> dict:
    """Map (kind, feature set, settings) to a function that fits that predictor."""
    found = {}
    for set_name, names in feature_sets.items():
        found["linear", set_name, ""] = lambda rows, names=names: {
            "selected": "median_regression", "regression": fit_regression(rows, names)}
        for depth in DEPTHS:
            for iterations in ITERATIONS:
                found["catboost", set_name, f"depth={depth}, trees={iterations}"] = (
                    lambda rows, names=names, depth=depth, iterations=iterations:
                    fit_catboost(rows, names, depth, iterations))
    return found


def refit(model: dict):
    """Return the function that trains a predictor with the saved model's settings."""
    if model["selected"] == "catboost":
        boosted = model["catboost"]
        depth = max(len(tree["splits"]) for tree in boosted["trees"])
        return lambda rows: fit_catboost(rows, boosted["features"], depth, len(boosted["trees"]))
    if model["selected"] == "median_regression":
        names = tuple(model["regression"]["coefficients"])
        return lambda rows: {"selected": "median_regression", "regression": fit_regression(rows, names)}
    return lambda rows: {"selected": model["selected"]}


def vehicle_folds(rows: list) -> list:
    """Yield (train, held out) pairs in which no vehicle is on both sides."""
    vehicles = sorted({row["tr_id"] for row, _ in rows})
    fold_of = {tr_id: index % FOLDS for index, tr_id in enumerate(vehicles)}
    return [
        ([item for item in rows if fold_of[item[0]["tr_id"]] != fold],
         [item for item in rows if fold_of[item[0]["tr_id"]] == fold])
        for fold in range(FOLDS)
    ]


def absolute_errors(model: dict, rows: list) -> list:
    return [abs(predict_delay(row, model) - delay) for row, delay in rows]


def cross_validate(rows: list, fit) -> float:
    errors = []
    for train, held_out in vehicle_folds(rows):
        errors += absolute_errors(fit(train), held_out)
    return mean(errors)


def print_comparison(scores: dict, fitted: dict, test: list, constant: float) -> None:
    """Show test errors of the best candidate by CV in every group; test picks nothing."""
    print("group (best settings by train CV) | train CV MAE, s | test MAE, s")
    print(f"constant: train median | - | {mean(abs(constant - delay) for _, delay in test):.2f}")
    groups = {}
    for key, score in scores.items():
        group = key[:-1]
        if group not in groups or score < scores[groups[group]]:
            groups[group] = key
    for key in groups.values():
        model = fitted[key]()
        label = ", ".join(str(part) for part in key if part)
        print(f"{label} | {scores[key]:.2f} | {mean(absolute_errors(model, test)):.2f}")


def save_model(model: dict, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=path.parent) as directory:
        staged = Path(directory) / path.name
        staged.write_text(json.dumps(model, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
        staged.replace(path)
    print(f"Model saved to {path}")
