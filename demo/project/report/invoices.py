"""Invoice totals by day for the finance export."""


def totals_by_day(invoices: list[tuple[str, float]]) -> dict[str, float]:
    totals: dict[str, float] = {}
    for issued_at, amount in invoices:
        day, _, _ = issued_at.partition(" ")
        totals[day] = totals.get(day, 0.0) + amount
    return totals
