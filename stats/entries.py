"""Edit selected Markdown sections without reformatting the rest of the dictionary."""

import re

import usage
from dictionary_state import PREFIX, split_state, with_state

FIELD = re.compile(r"^- \*\*([^*\n]+)\*\*[：:][ \t]*(.+)$", re.M)
REQUIRED = ({"原词与出处", "Term and source"}, {"方法内核", "Core"}, {"执行标志", "Signs"},
            {"常见误用", "Misuse"}, {"依据与效果", "来源与效果", "Evidence and effect"})


def sections(body):
    result = {}
    for match in usage.SECTION.finditer(body):
        if usage.TEMPLATE.search(match[1]):
            continue
        name, = usage.load_terms(match[0])
        if name in result:
            raise ValueError(f"ambiguous primary name: {name}")
        result[name] = match
    return result


def spellings(section):
    names, = usage.load_terms(section, preserve_case=True).values()
    return names


def keys(group):
    return {s.lower() for s in group}


def check_call(section):
    name = spellings(section)[0]
    calls = usage.CALL.findall(section)
    if len(calls) != 1 or usage.unnamed_calls(section) or calls[0].strip(" \t.。").lower() == name.lower():
        raise ValueError(f"call must include {name} and a task")


def new_section(request, starter):
    name = request["name"]
    source = sections(starter).get(name)
    if source and "section" not in request:
        return source[0].rstrip("\r\n")
    if source and request["op"] == "add" and source[0].strip() != request["section"].strip():
        raise ValueError("different starter section with this name, clarify before adding")
    text = request.get("section", "").strip()
    if not text.startswith("## ") or len(re.findall("^## ", text, re.M)) != 1 or PREFIX in text:
        raise ValueError("expected one complete section")
    if list(sections(text)) != [name]:
        raise ValueError("section does not match selection")
    labels = {label for label, value in FIELD.findall(text) if value.strip()}
    if not all(labels & required for required in REQUIRED):
        raise ValueError("missing source, core, signs, misuse or evidence")
    return text


def add(body, text):
    template = next((m.start() for m in usage.SECTION.finditer(body) if usage.TEMPLATE.search(m[1])), len(body))
    before = body[:template]
    newline = "\r\n" if "\r\n" in body else "\n"
    gap = "" if not before or before.endswith(newline * 2) else newline if before.endswith("\n") else newline * 2
    after = body[template:]
    return before + gap + text + newline + (newline if after else "") + after


def aliases(section, names, remove=False):
    if any(not s.strip() or re.search(r"[、,()（）\r\n。.*]", s) for s in names):
        raise ValueError("expected individual alias names")
    listed = list(usage.ALIASES.finditer(section))
    if len(listed) > 1:
        raise ValueError("ambiguous alias fields")
    zh = "：" in section.split("\n", 1)[0] or "**一句调用**" in section
    separator = "、" if zh else ", "
    if listed:
        match, = listed
        value = match[1].rstrip("\r")
        core = value.rstrip("。.")
        parts = re.split("[、,]", core)
        if remove:
            kept = [part for part in parts if re.sub(r"（.*?）|\(.*?\)", "", part).strip().lower() not in keys(names)]
            if len(kept) == len(parts):
                return section
            if not kept:
                return section[:match.start()] + section[match.end()+1:]
            changed = separator.join(part.strip() for part in kept)
        else:
            changed = core + (separator if core else "") + separator.join(names)
        return section[:match.start(1)] + changed + section[match.start(1)+len(core):]
    if remove:
        return section
    pos = section.index("\n") + 1
    label = "- **别名**：" if zh else "- **Aliases**: "
    return section[:pos] + label + separator.join(names) + ("\r\n" if "\r\n" in section else "\n") + section[pos:]


def revise(section, request):
    old, new = request["old"], request["new"]
    if not FIELD.fullmatch(old) or section.count(old) != 1 or old not in section.splitlines():
        raise ValueError("select one exact field")
    if not new or not all(FIELD.fullmatch(line) for line in new.splitlines()):
        raise ValueError("expected replacement field")
    changed = section.replace(old, new, 1)
    if spellings(section) != spellings(changed):
        raise ValueError("use alias or unalias to change names")
    if usage.CALL.findall(section) != usage.CALL.findall(changed):
        check_call(changed)
    return changed


def merge(source, target):
    names = [n for n in spellings(source) if n.lower() not in keys(spellings(target))]
    combined = aliases(target, names) if names else target
    # Keep distinct source fields as quoted notes, without a second active call or core.
    notes = []
    for line in source.splitlines()[1:]:
        if not line.strip() or line in target.splitlines():
            continue
        if usage.ALIASES.match(line) and not re.search(r"[（(]", line):
            continue
        if re.match(r"^- \*\*(?:一句调用|辅助调用示例|Call|Call example)\*\*[：:]", line):
            continue
        notes.append("> " + line.replace("**", "") if FIELD.match(line) else line)
    return combined + ("\n" + "\n".join(notes) + "\n\n" if notes else "")


def replace(body, match, value):
    return body[:match.start()] + value + body[match.end():]


def maintain(body, entries, request):
    op, name = request["op"], request["name"]
    if name not in entries:
        raise ValueError("select an unambiguous primary name")
    match = entries[name]
    if op in ("alias", "unalias"):
        alias = request["alias"].strip()
        if op == "alias":
            if alias.lower() in keys(spellings(match[0])):
                return body
            if any(alias.lower() in keys(spellings(m[0])) for m in entries.values()):
                raise ValueError("alias belongs to another entry")
        changed = aliases(match[0], [alias], op == "unalias")
    elif op == "revise":
        changed = revise(match[0], request)
    elif op == "merge":
        into = request["into"]
        if name == into or into not in entries:
            raise ValueError("select a distinct merge target")
        changed = merge(match[0], entries[into][0])
        remaining = replace(body, match, "")
        return replace(remaining, sections(remaining)[into], changed)
    else:
        raise ValueError("unknown operation")
    return replace(body, match, changed)


def edit_text(text, starter, blocked, request):
    removed, body, _ = split_state(text)
    entries = sections(body)
    op, name = request["op"], request["name"]
    if op in ("add", "restore"):
        present = {term for group in usage.load_terms(text).values() for term in group}
        if name.lower() in present:
            return text
        section = new_section(request, starter)
        check_call(section)
        names = keys(spellings(section))
        if names & present:
            raise ValueError("name or alias already in use")
        if op != "restore" and any(names & keys(group) for group in blocked):
            raise ValueError("deleted method requires explicit restore")
        removed = [group for group in removed if not names & keys(group)]
        body = add(body, section)
    elif op == "delete" and name in entries:
        removed = [*removed, spellings(entries[name][0])]
        body = replace(body, entries[name], "")
    else:
        body = maintain(body, entries, request)
    result = with_state(body, removed, not sections(body))
    usage.load_terms(result)
    return result
