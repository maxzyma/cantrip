"""Deletion history belongs to one dictionary. Hash the exact bytes left after the last deletion."""

import hashlib
import json

PREFIX = "<!-- cantrip:"


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def split_state(text):
    if PREFIX not in text:
        return [], text, False
    if not text.startswith(PREFIX):
        raise ValueError('misplaced dictionary metadata')
    line, separator, body = text.partition("\n")
    line = line.rstrip("\r")
    if not separator or not line.endswith(" -->") or PREFIX in body:
        raise ValueError("invalid dictionary metadata")
    state = json.loads(line[len(PREFIX):-4])
    if not isinstance(state, dict) or set(state) - {"removed", "empty"}:
        raise ValueError("invalid dictionary metadata")
    removed = state.get("removed")
    if not isinstance(removed, list) or not all(
        isinstance(group, list) and group and all(isinstance(s, str) and s.strip() for s in group)
        for group in removed
    ):
        raise ValueError("invalid deletion history")
    if "empty" in state and (not removed or state["empty"] != digest(body)):
        raise ValueError("empty dictionary has changed")
    return removed, body, "empty" in state


def with_state(body, removed, empty=False):
    if not removed and not empty:
        return body
    state = {"removed": removed, **({"empty": digest(body)} if empty else {})}
    payload = json.dumps(state, ensure_ascii=False, separators=(",", ":")).replace("--", r"\u002d\u002d")
    return f"{PREFIX}{payload} -->\n{body}"
