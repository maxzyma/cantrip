import unittest

from report.orders import orders_per_day


class OrdersPerDay(unittest.TestCase):
    def test_counts_by_day(self):
        self.assertEqual(orders_per_day(["2026-12-08 09:00:00", "2026-12-08 17:45:00"]), {"2026-12-08": 2})

    def test_timestamps_from_the_new_checkout_service(self):
        # The new service sends ISO 8601, with a T between date and time.
        self.assertEqual(orders_per_day(["2026-12-09T08:30:00", "2026-12-09T21:10:00"]), {"2026-12-09": 2})


if __name__ == "__main__":
    unittest.main()
