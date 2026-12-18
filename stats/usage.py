#!/usr/bin/env python3
"""Count how often dictionary method names are invoked in local agent sessions.

scan    read only the bytes appended since the last run, append hits to
        <data>/<host>.jsonl, print a one-line JSON summary
report  scan, then recompute the table from every <data>/*.jsonl and cantrip's ledger
check   list dictionary entries whose call sentence does not name the entry

The dictionary and the store default to cantrip's config: its `dictionary` (else the
starter one cantrip ships), and `usage/` beside config.json. Sessions are only read, never written.

Prompt text is never stored: a hit keeps the word, time, session and origin.
"""
import argparse
import datetime as dt
import json
import os
import re
import socket
import sys
from pathlib import Path

if __package__:
    from .dictionary_state import split_state
else:
    from dictionary_state import split_state

STALE_DAYS = 60
# shortcut: a pasted document mentions method names without invoking them, so
# long prompts are skipped; lower-case substring matching misses paraphrases.
MAX_PROMPT_CHARS = 2000
META_TALK = ("魔法词", "magic word")
# A prompt naming a word cantrip filled in within this long of the adoption was not spontaneous.
# shortcut: every such prompt in the window counts as adopted, not only the first; fine while adoptions are rare.
ADOPTED_WINDOW = dt.timedelta(hours=1)
# A cue counts as followed when the person names the word this soon after it, before the next cue.
FOLLOW_WINDOW = dt.timedelta(hours=1)
# Cued at least this often and never followed: the word is listed as one the cues are not landing for.
UNFOLLOWED_MIN_CUES = 5
DICTIONARIES = Path(__file__).resolve().parent.parent / "dictionary"
SECTION = re.compile(r"^## (.+)\n((?:(?!^## ).*\n?)*)", re.M)
# The entry layout is read as hooks/dictionary.ts reads it, Chinese and English forms alike; change them together.
ALIASES = re.compile(r"^- \*\*(?:别名|Aliases)\*\*[：:][ \t]*(.*)$", re.M)
CALL = re.compile(r"\*\*(?:一句调用|辅助调用示例|Call|Call example)\*\*[：:][ \t]*(.*)")
TEMPLATE = re.compile(r"模板|template", re.I)


class FormatError(Exception):
    """The dictionary or a session file could not be interpreted."""


def _entries(text):
    """Keep the filled name separate from alternatives used for counting."""
    try:
        _, content, empty = split_state(text)
    except ValueError as error:
        raise FormatError(f"invalid dictionary metadata: {error}") from error
    found = False
    for heading, body in SECTION.findall(content.replace("\r\n", "\n")):
        if TEMPLATE.search(heading):
            continue
        if empty:
            raise FormatError("dictionary marked empty contains an entry")
        name = re.split(r"[：，]|:\s", heading)[-1].strip()
        match = re.match(r"(.+?)(?:（(.+?)）|\s\((.+?)\))$", name)
        name, other = (match.group(1), match.group(2) or match.group(3)) if match else (name, None)
        name = re.sub(r"《.*?》", "", name).strip()
        if not name:
            raise FormatError("dictionary entry has no name")
        listed = ALIASES.search(body)
        aliases = re.split(r"[、,]", re.sub(r"（.*?）|\(.*?\)|[。.]", "", listed.group(1))) if listed else []
        found = True
        yield heading, body, name, [t.strip() for t in (name, other, *aliases) if t and t.strip()]
    if not (found or empty):
        raise FormatError("no entries parsed from the dictionary")


def load_terms(text, *, preserve_case=False):
    """Map names to the terms used for matching, keeping original case for dictionary edits."""
    return {name: matches if preserve_case else [term.lower() for term in matches]
            for _, _, name, matches in _entries(text)}


def find_words(prompt, terms):
    if len(prompt) > MAX_PROMPT_CHARS or prompt.lstrip().startswith("<"):
        return []
    low = prompt.lower()
    if any(marker in low for marker in META_TALK):
        return []
    return [word for word, needles in terms.items() if any(named(n, low) for n in needles)]


def named(needle, low):
    """Whether the prompt names the term: a Latin term must stand as a word (`8d` is not in `a8d3`)."""
    latin = lambda char: char.isascii() and char.isalnum()
    pattern = ("(?<![a-z0-9])" if latin(needle[0]) else "") + re.escape(needle) + ("(?![a-z0-9])" if latin(needle[-1]) else "")
    return re.search(pattern, low) is not None


def new_lines(path, state):
    """Yield complete lines appended since the stored offset, then advance it."""
    key, size = str(path), path.stat().st_size
    offset = state.get(key, 0)
    if size < offset:
        offset = 0
    if size == offset:
        return
    with path.open("rb") as handle:
        handle.seek(offset)
        chunk = handle.read()
    end = chunk.rfind(b"\n") + 1  # a half-written last line waits for the next run
    state[key] = offset + end
    for raw in chunk[:end].splitlines():
        if raw.strip():
            yield raw.decode("utf-8", "replace")


def claude_prompts(path, lines):
    """Yield (timestamp, session, origin, text) for prompts in a Claude Code file."""
    delegated = "subagents" in path.parts
    seen = recognized = 0
    for line in lines:
        seen += 1
        try:
            record = json.loads(line)
        except ValueError:
            continue
        if "type" not in record:
            continue
        recognized += 1
        if record["type"] != "user" or record.get("isMeta") or "toolUseResult" in record:
            continue
        content = (record.get("message") or {}).get("content")
        if isinstance(content, list):
            if any(block.get("type") == "tool_result" for block in content):
                continue
            content = " ".join(block.get("text", "") for block in content)
        if not isinstance(content, str):
            continue
        source = record.get("promptSource")
        if source == "system":
            continue
        origin = "ai" if delegated else "auto" if source == "sdk" else "user"
        yield record.get("timestamp", ""), record.get("sessionId", path.stem), origin, content
    if seen and not recognized:
        raise FormatError(f"no known records in {path}")


def codex_prompts(path, lines):
    """Yield prompts from Codex history.jsonl, which holds user-typed text only."""
    for line in lines:
        try:
            record = json.loads(line)
            stamp = dt.datetime.fromtimestamp(record["ts"], dt.timezone.utc)
            yield stamp.isoformat(), record["session_id"], "user", record["text"]
        except (ValueError, KeyError, TypeError) as error:
            raise FormatError(f"unexpected line in {path}: {error!r}") from error


def parse_time(stamp):
    return dt.datetime.fromisoformat(stamp.replace("Z", "+00:00"))


def config_dir(home, env):
    return (Path(env["XDG_CONFIG_HOME"]) if env.get("XDG_CONFIG_HOME") else home / ".config") / "cantrip"


def setting(home, env, key):
    """A cantrip setting as cantrip resolves it (hooks/config.ts): CANTRIP_<KEY>, then config.json; '' when unset."""
    value = env.get(f"CANTRIP_{key.upper()}", "").strip()
    if value:
        return value
    path = config_dir(home, env) / "config.json"
    try:
        config = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return ""
    except (OSError, ValueError) as error:
        raise FormatError(f"cannot read {path}: {error}") from error
    if not isinstance(config, dict) or not isinstance(config.get(key, ""), str):
        raise FormatError(f"invalid {key} setting in {path}")
    return config.get(key, "").strip()


def starter(home, env):
    """The starter dictionary cantrip uses (hooks/config.ts): Chinese when the language is, else English."""
    tags = [setting(home, env, "language"), *(env.get(key, "") for key in ("LC_ALL", "LC_MESSAGES", "LANG"))]
    tag = next((t.strip().lower() for t in tags if t.strip()), "")
    return DICTIONARIES / ("starter.md" if re.match(r"zh(?![a-z])", tag) else "starter.en.md")


def ledger_path(home, env):
    """cantrip's ledger; beside config.json when unset."""
    return Path(setting(home, env, "ledger") or config_dir(home, env) / "ledger.jsonl")


def ledger_files(path):
    """The ledger as configured, then one file per session beside it (hooks/config.ts ledgerFile)."""
    name = str(path)
    sessions = Path(name[:-len(".jsonl")] if name.endswith(".jsonl") else name + ".d")
    return [path, *sorted(sessions.glob("*.jsonl"))]


def ledger_rows(path, *events):
    """(session, time, row) for each ledger line of those events; none without a ledger."""
    found = []
    for file in ledger_files(path):
        try:
            text = file.read_text()
        except (FileNotFoundError, IsADirectoryError):
            continue
        for line in text.splitlines():
            try:
                row = json.loads(line)
                if row.get("event") in events:
                    found.append((row["session"], parse_time(row["at"]), row))
            except (ValueError, KeyError, TypeError, AttributeError):
                continue  # a line torn by a crash is no event
    return found


def adoptions(path):
    """(session, word, time) for each word adopted from a cantrip cue."""
    return [(session, row["word"], at) for session, at, row in ledger_rows(path, "adopted") if "word" in row]


def followed(path, hits, name_of=lambda word: word):
    """Per word [times cued, times the person's next prompt named it].

    Next prompt: a user hit in the same session before the next cue there, within FOLLOW_WINDOW."""
    # `judged` rows (every turn, some with no word shown) replaced `cued` ones; both count.
    cued = sorted(ledger_rows(path, "cued", "judged"), key=lambda item: item[:2])
    said = {}
    for hit in hits:
        if hit["origin"] in ("user", "cue"):
            said.setdefault((hit["session"], hit["word"]), []).append(parse_time(hit["ts"]))
    counts = {}
    for index, (session, at, row) in enumerate(cued):
        end = at + FOLLOW_WINDOW
        if index + 1 < len(cued) and cued[index + 1][0] == session:
            end = min(end, cued[index + 1][1])
        for word in row.get("words") or []:
            name = name_of(word.get("name")) if isinstance(word, dict) else None
            count = counts.setdefault(name, [0, 0])
            count[0] += 1
            count[1] += any(at <= when <= end for when in said.get((session, name), []))
    return counts


def adopted(hit, taken):
    """A user prompt naming a word adopted in the same session shortly before."""
    if hit["origin"] != "user" or not taken:
        return False
    at = parse_time(hit["ts"])
    return any(session == hit["session"] and word == hit["word"] and dt.timedelta(0) <= at - when <= ADOPTED_WINDOW
               for session, word, when in taken)


def scan(home, terms, state, env=None):
    """Return (hits, files_read); mutates state offsets. Origin `cue` marks a prompt cantrip filled in."""
    if not terms:
        return [], 0
    name_of = current(terms)
    taken = [(session, name_of(word), at)
             for session, word, at in adoptions(ledger_path(home, os.environ if env is None else env))]
    sources = [("claude", p, claude_prompts) for p in sorted((home / ".claude/projects").rglob("*.jsonl"))]
    history = home / ".codex/history.jsonl"
    if history.is_file():
        sources.append(("codex", history, codex_prompts))
    if not sources:
        raise FormatError(f"no session files under {home}")
    hits, files_read = [], 0
    for product, path, parser in sources:
        lines = list(new_lines(path, state))
        if not lines:
            continue
        files_read += 1
        for stamp, session, origin, text in parser(path, lines):
            for word in find_words(text, terms):
                hit = {"ts": stamp, "product": product, "session": session, "origin": origin, "word": word}
                hits.append({**hit, "origin": "cue"} if adopted(hit, taken) else hit)
    return hits, files_read


def current(terms):
    """Map a recorded word to its entry's name today: a renamed entry keeps its old name as an alias, and its history."""
    known = {match: name for name, matches in terms.items() for match in matches}
    return lambda word: known.get(str(word).lower(), word)


def summarize(hits, terms, now):
    """Per word: distinct sessions by origin, distinct user calls, last user call."""
    table = {word: {"user": set(), "ai": set(), "auto": set(), "cue": set(), "calls": set(), "last": ""}
             for word in terms}
    for hit in hits:
        row = table.get(hit["word"])
        if row is None:  # entry since renamed or removed
            continue
        row[hit["origin"]].add(hit["session"])
        if hit["origin"] == "user":
            # a session resumed from another directory repeats its records in a second file
            row["calls"].add((hit["session"], hit["ts"]))
            row["last"] = max(row["last"], hit["ts"][:10])
    cutoff = (now - dt.timedelta(days=STALE_DAYS)).date().isoformat()
    stale = [word for word, row in table.items() if row["last"] < cutoff]
    return table, stale


def read_hits(data_dir, name_of=lambda word: word):
    hits = []
    for path in sorted(data_dir.glob("*.jsonl")):
        hits += [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    return [{**hit, "word": name_of(hit["word"])} for hit in hits]


def unnamed_calls(text):
    """Return (heading, call) for missing examples and those not naming the filled name."""
    missing = []
    for heading, body, name, _ in _entries(text):
        example = CALL.search(body)
        call = example.group(1).strip() if example else ""
        if not named(name.lower(), call.lower()):
            missing.append((heading, call))
    return missing


def _dictionary_text(args, env):
    """Preserve CRLF: the last deletion's digest covers the original bytes."""
    configured = args.dictionary or setting(args.home, env, "dictionary")
    dictionary = Path(configured) if configured else starter(args.home, env)
    if not dictionary.is_file():
        raise FormatError(f"dictionary not found: {dictionary}")
    return dictionary.read_bytes().decode("utf-8")


def _record_scan(home, terms, env, data, state_file):
    """Advance read offsets only after saving the corresponding hits."""
    state = json.loads(state_file.read_text()) if state_file.is_file() else {}
    hits, files_read = scan(home, terms, state, env)
    data.mkdir(parents=True, exist_ok=True)
    if hits:
        with (data / f"{socket.gethostname().split('.')[0]}.jsonl").open("a") as out:
            out.writelines(json.dumps(h, ensure_ascii=False) + "\n" for h in hits)
    state_file.parent.mkdir(parents=True, exist_ok=True)
    state_file.write_text(json.dumps(state))
    return files_read, len(hits)


def _arguments(argv):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("command", choices=["scan", "report", "check"])
    parser.add_argument("--home", type=Path, default=Path.home())
    parser.add_argument("--dictionary", type=Path, help="default: cantrip's dictionary")
    parser.add_argument("--data", type=Path, help="default: usage/data beside cantrip's config.json")
    parser.add_argument("--state", type=Path, help="default: usage/state.json beside cantrip's config.json")
    return parser.parse_args(argv)


def main(argv=None, env=None):
    args = _arguments(argv)
    env = os.environ if env is None else env
    # Each store keeps its own read offsets; two stores never share one, so neither double-counts.
    store = config_dir(args.home, env) / "usage"
    data, state_file = args.data or store / "data", args.state or store / "state.json"
    now = dt.datetime.now(dt.timezone.utc)
    try:
        text = _dictionary_text(args, env)
        terms = load_terms(text)
        if not terms:
            # Do not advance offsets or read history until there are terms to match again.
            if args.command == "scan":
                print(json.dumps({"entries": 0, "files": 0, "hits": 0, "stale": []}))
            else:
                print("No entries in this dictionary.")
            return 0
        if args.command == "check":
            missing = unnamed_calls(text)
            for heading, call in missing:
                print(f"{heading} | {call or '(missing call)'}")
            return 1 if missing else 0
        # report scans first: a table read before any scan would show every word at zero.
        files_read, hit_count = _record_scan(args.home, terms, env, data, state_file)
        all_hits = read_hits(data, current(terms))
        table, stale = summarize(all_hits, terms, now)
        if args.command == "scan":
            print(json.dumps({"files": files_read, "hits": hit_count, "stale": stale}, ensure_ascii=False))
        else:
            cues = followed(ledger_path(args.home, env), all_hits, current(terms))
            print("| word | user calls | user sessions | cued | followed in the next prompt | sessions adopted from a cue "
                  "| sessions delegated to an agent | automated sessions | last user call |\n"
                  "|---|---|---|---|---|---|---|---|---|")
            for word, row in sorted(table.items(), key=lambda item: -len(item[1]["calls"])):
                shown, used = cues.get(word, (0, 0))
                print(f"| {word} | {len(row['calls'])} | {len(row['user'])} | {shown} | {used} | {len(row['cue'])} "
                      f"| {len(row['ai'])} "
                      f"| {len(row['auto'])} "
                      f"| {row['last'] or 'never'} |")
            print(f"\nNo user call in {STALE_DAYS} days: {', '.join(stale) or 'none'}")
            unfollowed = [word for word in table if cues.get(word, (0, 0))[0] >= UNFOLLOWED_MIN_CUES
                          and not cues[word][1]]
            print(f"Cued {UNFOLLOWED_MIN_CUES} times or more and never followed: {', '.join(unfollowed) or 'none'}")
    except (FormatError, OSError, ValueError) as error:
        print(f"magic-words-usage failed: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
