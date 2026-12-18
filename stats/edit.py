"""Read the effective dictionary or apply one authorized edit from JSON on stdin."""

import argparse
import fcntl
import json
import os
from pathlib import Path
import sys
import tempfile

import usage
from entries import edit_text
from dictionary_state import digest, split_state


def settings(path):
    try:
        raw = path.read_bytes().decode()
    except FileNotFoundError:
        return None, {}
    config = json.loads(raw)
    if not isinstance(config, dict) or not all(
        isinstance(config.get(k, ""), str) for k in ("dictionary", "ledger", "language")
    ):
        raise ValueError(f"invalid config: {path}")
    saved = config.get("starterSeenByDictionary", {})
    if not isinstance(saved, dict) or not all(
        isinstance(group, list) and all(isinstance(s, str) and s.strip() for s in group)
        for group in [config.get("starterSeen", []), *saved.values()]
    ):
        raise ValueError(f"invalid starter history: {path}")
    return raw, config


def history(config):
    owner = config.get("dictionary", "").strip()
    saved = config.get("starterSeenByDictionary", {})
    if owner and "starterSeen" in config:
        return {**saved, owner: config["starterSeen"]}
    return saved


def personal(path):
    if not path.is_absolute() or usage.DICTIONARIES.parent in path.resolve().parents:
        raise ValueError("use an absolute dictionary path outside the plugin")
    return path.resolve(strict=True)


def snapshot(home, env):
    raw, config = settings(usage.config_dir(home, env) / "config.json")
    starter = usage.starter(home, env)
    default = starter.read_bytes().decode()
    saved = config.get("dictionary", "").strip()
    target = env.get("CANTRIP_DICTIONARY", "").strip() or saved
    text = personal(Path(target)).read_bytes().decode() if target else default
    names = usage.load_terms(text)
    source = usage.load_terms(default, preserve_case=True)
    present = {term for group in names.values() for term in group}
    removed, _, _ = split_state(text)
    seen = [source[name] for name in history(config).get(target, []) if name in source]
    blocked = [group for group in removed + seen if present.isdisjoint(t.lower() for t in group)]
    info = dict(dictionary=target or str(starter), starter=str(starter), saved=saved, removed=blocked,
                revision=digest(json.dumps([target, raw, text, str(starter), default], ensure_ascii=False)))
    return info, text, default


def inspect(home, env):
    return snapshot(home, env)[0]


class PendingCopy(OSError):
    def __init__(self, path, token, cause):
        super().__init__(f"copy saved to {path}, config not confirmed: {cause}")
        self.resume = token


def write(path, previous, text, guard):
    """Stage in the same directory. Never replace an unknown first copy."""
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        temp = Path(stream.name)
        try:
            stream.write(text.encode())
            stream.flush()
            os.fsync(stream.fileno())
            if previous is None:
                guard()
                os.link(temp, path)
                return
            # Different config directories can select the same dictionary.
            with path.open("rb") as current:
                fcntl.flock(current, fcntl.LOCK_EX)
                guard()
                if path.is_symlink() or not os.path.samestat(os.fstat(current.fileno()), path.stat()):
                    raise ValueError(f"{path} changed, inspect again")
                if current.read().decode() != previous:
                    raise ValueError(f"{path} changed, inspect again")
                temp.chmod(path.stat().st_mode & 0o777)
                os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def save_config(path, raw, config, target, seen, guard):
    saved = history(config)
    updated = {**config, "dictionary": target, "starterSeen": seen,
               "starterSeenByDictionary": {k: v for k, v in saved.items() if k != target}}
    if updated != config:
        write(path, raw, json.dumps(updated, ensure_ascii=False, indent=2) + "\n", guard)


def switch(home, env, request, path, raw, config):
    target = str(Path(request["path"]).expanduser())
    text = personal(Path(target)).read_bytes().decode()
    usage.load_terms(text)

    def guard():
        if personal(Path(target)).read_bytes().decode() != text:
            raise ValueError("selected dictionary changed")

    save_config(path, raw, config, target, history(config).get(target, []), guard)
    effective = env.get("CANTRIP_DICTIONARY", "").strip() or target
    if settings(path)[1].get("dictionary") != target:
        raise ValueError("switch not confirmed, inspect again")
    return dict(saved=target, dictionary=effective, active=effective == target)


def copy_token(path, text):
    stat = path.stat()
    return digest(f"{path}:{stat.st_dev}:{stat.st_ino}:{stat.st_mtime_ns}:{text}")


def first_copy(path, raw, config, starter, text, request, guard):
    target = path.with_name("magic-words.md")
    if "resume" in request:
        if target.is_symlink() or target.read_bytes().decode() != text or request["resume"] != copy_token(target, text):
            raise ValueError("cannot confirm previous copy")
    else:
        write(target, None, text, guard)
    token = copy_token(target, text)

    def confirm():
        guard()
        if target.read_bytes().decode() != text or copy_token(target, text) != token:
            raise ValueError("copy changed before activation")

    try:
        save_config(path, raw, config, str(target), list(usage.load_terms(starter)), confirm)
    except (OSError, ValueError, usage.FormatError) as error:
        raise PendingCopy(target, token, error) from error
    return str(target)


def apply_locked(home, env, request, path):
    raw, config = settings(path)
    if request["op"] == "switch":
        return switch(home, env, request, path, raw, config)
    info, text, starter = snapshot(home, env)

    def guard():
        if any(request[k] != info[k] for k in ("dictionary", "revision")) or inspect(home, env) != info:
            raise ValueError("dictionary or settings changed, inspect again")

    guard()
    result = edit_text(text, starter, info["removed"], request)
    if result == text:
        return {**info, "changed": False}
    target = info["dictionary"]
    if target == info["starter"]:
        target = first_copy(path, raw, config, starter, result, request, guard)
    else:
        write(personal(Path(target)), text, result, guard)
    try:
        current, actual, _ = snapshot(home, env)
    except (OSError, ValueError, usage.FormatError) as error:
        raise ValueError(f"saved {target}, readback failed: {error}") from error
    if current["dictionary"] != target or actual != result:
        raise ValueError(f"saved {target}, effective dictionary not confirmed")
    return {**current, "changed": True}


def apply(home, env, request):
    if not isinstance(request, dict) or not all(isinstance(s, str) for s in request.values()):
        raise ValueError("expected one edit with string fields")
    folder = usage.config_dir(home, env)
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(folder, os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        return apply_locked(home, env, request, folder / "config.json")
    finally:
        os.close(fd)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("inspect", "apply"))
    args = parser.parse_args()
    try:
        home = Path.home()
        result = inspect(home, os.environ) if args.command == "inspect" else apply(home, os.environ, json.load(sys.stdin))
    except (OSError, ValueError, usage.FormatError, KeyError, TypeError) as error:
        detail = {"resume": error.resume} if isinstance(error, PendingCopy) else {}
        print(json.dumps({"error": str(error), **detail}, ensure_ascii=False), file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
