import unittest

from report.invoices import totals_by_day
from report.shipments import group_by_day


class OtherReports(unittest.TestCase):
    def test_invoice_totals(self):
        self.assertEqual(totals_by_day([("2026-12-08 10:00:00", 20.0), ("2026-12-08 11:00:00", 5.5)]), {"2026-12-08": 25.5})

    def test_shipments(self):
        self.assertEqual(group_by_day([("P1", "2026-12-08 07:00:00")]), {"2026-12-08": ["P1"]})


if __name__ == "__main__":
    unittest.main()
