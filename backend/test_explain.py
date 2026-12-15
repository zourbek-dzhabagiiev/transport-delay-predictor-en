import unittest

from backend.forecast import HistoryForecasts
from ml import (
    METRES_PER_DEGREE, NS_PER_SECOND, Fix, Stop, empty_explanation, explain, factors,
    parse_timestamp_ns,
)


def at(seconds):
    return seconds * NS_PER_SECOND


STOPS = (
    Stop("1", at(100), 55.0, 37.0, "Первая"),
    Stop("2", at(400), 55.0 + 1000 / METRES_PER_DEGREE, 37.0, "Вторая"),
    Stop("3", at(700), 55.0 + 2000 / METRES_PER_DEGREE, 37.0, ""),
)
MODEL = {"selected": "median_regression", "regression": {
    "intercept": 100.0,
    "coefficients": {"cur_dev_s": 0.5, "idle_s": 1.0},
    "fill_values": {"cur_dev_s": 0.0, "idle_s": 20.0},
}}


class ExplainTest(unittest.TestCase):
    def fixes(self):
        return [Fix(at(130), STOPS[0].lat, 37.0), Fix(at(520), STOPS[1].lat, 37.0)]

    def run_case(self, at_s, fixes, delay=200, idle_s=90.0):
        row = {"cur_dev_s": 120, "idle_s": idle_s, "mean_speed_kmh": 5}
        return explain(delay, 0.8, row, MODEL, STOPS, fixes, at(at_s), 50)

    def test_growth_between_passed_stops_names_the_segment_and_its_track(self):
        result = self.run_case(560, self.fixes())

        self.assertEqual(result["patterns"], ["Отставание растёт", "Стоянка", "Низкая скорость"])
        self.assertEqual(result["problemSegment"], "«Первая» – «Вторая»")
        self.assertEqual(len(result["problemPath"]), 2)
        self.assertIn("с +30 с до +2 мин", result["reason"])
        self.assertIn("Можно", result["recommendation"])

    def test_observations_after_t_change_nothing(self):
        later = Fix(at(900), STOPS[2].lat, 37.0)
        self.assertEqual(self.run_case(560, [*self.fixes(), later]), self.run_case(560, self.fixes()))

    def test_passes_out_of_plan_order_do_not_make_a_segment(self):
        stops = (STOPS[1], Stop("4", at(1000), STOPS[0].lat, 37.0, "Обратная"))
        fixes = [Fix(at(130), STOPS[0].lat, 37.0), Fix(at(520), STOPS[1].lat, 37.0)]
        row = {"cur_dev_s": 120, "idle_s": None, "mean_speed_kmh": None}
        result = explain(200, 0.8, row, MODEL, stops, fixes, at(560), 50)

        self.assertNotIn("Отставание растёт", result["patterns"])

    def test_overdue_stop_and_missing_address(self):
        result = self.run_case(900, self.fixes())

        self.assertIn("Остановка не пройдена по плану", result["patterns"])
        self.assertIn("остановка без адреса (по плану в 00:11)", result["reason"])

    def test_nothing_is_claimed_without_alert_or_observations(self):
        self.assertEqual(self.run_case(560, self.fixes(), delay=100), empty_explanation())
        result = self.run_case(560, [], idle_s=None)
        self.assertEqual(result["patterns"], ["Низкая скорость"])
        self.assertIsNone(result["problemSegment"])
        self.assertIsNone(result["problemPath"])

    def test_factor_effects_add_up_to_the_forecast(self):
        items = factors({"cur_dev_s": 120, "idle_s": 90}, MODEL, 230.0)

        self.assertEqual([item["effectS"] for item in items], [70, 60, 100])
        self.assertEqual(sum(item["effectS"] for item in items), 230)

    def test_documented_history_case(self):
        case = HistoryForecasts().at("7001", parse_timestamp_ns("2026-03-06 07:45:00"))

        self.assertEqual(case["problemSegment"], "«ост. «Школа искусств»» – «ост. «Ореховый сад»»")
        self.assertEqual(case["patterns"], ["Отставание растёт"])
        self.assertEqual(sum(item["effectS"] for item in case["factors"]), round(case["forecastS"]))


if __name__ == "__main__":
    unittest.main()
