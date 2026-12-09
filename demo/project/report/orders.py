"""Daily order counts for the morning report."""
from collections import Counter


def order_day(placed_at: str) -> str:
    """The calendar day of an order timestamp, e.g. "2026-12-09 08:30:00" -> "2026-12-09"."""
    return placed_at.split(" ")[0]


def orders_per_day(timestamps: list[str]) -> dict[str, int]:
    return dict(Counter(order_day(t) for t in timestamps))
