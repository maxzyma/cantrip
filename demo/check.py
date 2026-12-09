"""Checks the ledger a demo run left behind, so the recording doubles as an end-to-end test.

Usage: python3 demo/check.py <dir given to or printed by setup.sh>
"""
import json
import sys
from pathlib import Path


def rows(root: Path) -> list[dict]:
    files = sorted((root / "config" / "cantrip").rglob("*.jsonl"), key=lambda f: f.stat().st_mtime)
    return [json.loads(line) for f in files if f.name != "labels.jsonl" for line in f.read_text().splitlines() if line.strip()]


def main() -> int:
    ledger = rows(Path(sys.argv[1]))
    judged = [r for r in ledger if r.get("event") == "judged"]
    cued = [r for r in judged if r.get("words")]
    checks = {
        "a turn was judged": bool(judged),
        "a turn drew a cue": bool(cued),
        "a cue was pressed": any(r.get("event") == "adopted" for r in ledger),
        "the pressed word was sent": any(r.get("event") == "said" and r.get("adopted") for r in ledger),
        "it was sent with the person's own words": any(r.get("event") == "said" and r.get("verbatim") is False for r in ledger),
        "the last turn stayed quiet": bool(judged) and not judged[-1].get("words"),
        "no call failed": not any(r.get("event") == "failed" for r in ledger),
    }
    for row in cued:
        print("cued:", ", ".join(f"{w['name']} ({w['level']}: {w['here']})" for w in row["words"]))
    for name, ok in checks.items():
        print("ok  " if ok else "FAIL", name)
    return 0 if all(checks.values()) else 1


if __name__ == "__main__":
    sys.exit(main())
