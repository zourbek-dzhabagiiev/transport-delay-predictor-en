import unittest

from ml import NS_PER_SECOND, Fix, Stop, route_view


def ns(seconds: float) -> int:
    return int(seconds * NS_PER_SECOND)


STOPS = tuple(
    Stop(str(index), ns(planned), 55.0 + index / 100, 37.0, f"Остановка {index}")
    for index, planned in enumerate((-4000, 1000, 1100, 1700, 2000, 4000))
)
FIXES = [Fix(ns(1030), 55.01, 37.0), Fix(ns(1180), 55.02, 37.0)]


class RouteViewTest(unittest.TestCase):
    def test_marks_observed_stops_and_the_stretch_up_to_the_target(self):
        view = route_view(STOPS, FIXES, ns(1200), 50, target_stop_id="4", forecast_s=200.4)

        self.assertEqual([point["address"][-1] for point in view["route"]], ["1", "2", "3", "4"])
        self.assertEqual([(point.get("delayS"), point.get("forecast", False)) for point in view["route"]],
                         [(30, False), (80, False), (200, True), (200, True)])
        self.assertEqual(view["devHistory"], [{"t": "1970-01-01 00:17:10", "devS": 30},
                                              {"t": "1970-01-01 00:19:40", "devS": 80}])

    def test_a_match_of_another_visit_is_not_drawn(self):
        # The stop planned at 2000 sits where the vehicle passes between two earlier ones.
        stops = (*STOPS[:3], Stop("loop", ns(2000), 55.015, 37.0, "Повтор"))
        fixes = sorted([*FIXES, Fix(ns(1100), 55.015, 37.0)])
        history = route_view(stops, fixes, ns(1200), 50)["devHistory"]
        self.assertEqual([point["devS"] for point in history], [30, 80])

    def test_packets_after_the_moment_change_nothing(self):
        later = [*FIXES, Fix(ns(1300), 55.03, 37.0)]
        self.assertEqual(route_view(STOPS, later, ns(1200), 50), route_view(STOPS, FIXES, ns(1200), 50))

    def test_without_gps_or_forecast_only_the_plan_remains(self):
        view = route_view(STOPS, [], ns(1200), 50, target_stop_id="4")
        self.assertEqual(view["devHistory"], [])
        self.assertTrue(view["route"])
        self.assertFalse(any("delayS" in point for point in view["route"]))


if __name__ == "__main__":
    unittest.main()
