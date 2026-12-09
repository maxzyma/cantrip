"""Shipments grouped by the day they left the warehouse."""
import re

DAY = re.compile(r"(\S+) ")


def shipped_on(shipped_at: str) -> str:
    return DAY.match(shipped_at).group(1)


def group_by_day(shipments: list[tuple[str, str]]) -> dict[str, list[str]]:
    days: dict[str, list[str]] = {}
    for parcel, shipped_at in shipments:
        days.setdefault(shipped_on(shipped_at), []).append(parcel)
    return days
