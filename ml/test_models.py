import json
import unittest

from ml import LIVE_MODEL_PATH, MODEL_PATH, factors, predict, predict_delay


BOOSTED = {"selected": "catboost", "catboost": {
    "features": ["cur_dev_s", "idle_s"],
    "fill_values": {"cur_dev_s": 0.0, "idle_s": 50.0},
    "scale": 2.0,
    "bias": 10.0,
    "trees": [{"splits": [[0, 1.0], [1, 20.0]], "leaves": [0.0, 30.0, 60.0, 90.0]}],
}}


class BoostedModelTest(unittest.TestCase):
    def predict(self, cur_dev_s, idle_s):
        return predict_delay({"cur_dev_s": cur_dev_s, "idle_s": idle_s}, BOOSTED)

    def test_each_split_sets_one_bit_of_the_leaf_index(self):
        self.assertEqual(self.predict("2", 0), 70)
        self.assertEqual(self.predict(1, 30), 130)
        self.assertEqual(self.predict(2, None), 190)

    def test_values_are_compared_in_single_precision_as_catboost_does(self):
        self.assertEqual(self.predict(1.0000000001, 0), 10)

    def test_factor_effects_add_up_to_the_forecast(self):
        row = {"cur_dev_s": 2, "idle_s": 0}
        items = factors(row, BOOSTED, predict_delay(row, BOOSTED))

        self.assertEqual([item["effectS"] for item in items], [-120, 60, 130])

    def test_saved_models_reproduce_the_catboost_predictions(self):
        for path in (MODEL_PATH, LIVE_MODEL_PATH):
            model = json.loads(path.read_text(encoding="utf-8"))
            names = model["catboost"]["features"]
            reference = model["reference"]
            with self.subTest(path.name):
                self.assertGreaterEqual(len(reference["rows"]), 100)
                for values, expected in zip(reference["rows"], reference["predictions"], strict=True):
                    self.assertAlmostEqual(
                        predict_delay(dict(zip(names, values)), model), expected, delta=0.01
                    )

class ProbabilityInputTest(unittest.TestCase):
    def probability(self, source):
        table = {"input": source, "upper_bounds_s": [100], "probabilities": [0.25, 0.75]}
        return predict({"cur_dev_s": 2, "idle_s": None}, BOOSTED, table)[1]

    def test_table_is_read_with_the_input_it_was_fitted_on(self):
        self.assertEqual(self.probability("forecast_s"), 0.75)
        self.assertEqual(self.probability("cur_dev_s"), 0.25)


if __name__ == "__main__":
    unittest.main()
