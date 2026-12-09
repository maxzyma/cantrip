---
name: magic-words
description: Background and rules for AI magic words (方法名, method names used to call a method in a prompt), the person's magic-word dictionary, and the cantrip (锦囊) config that points to it. Use when looking up, explaining, adding or revising a magic word or a dictionary entry, or when asked to show or change the cantrip (锦囊) config or set its dictionary path, how often the words are used, or to review the cues cantrip showed (复盘锦囊). Not for carrying out a method the person calls by name ("用事前验尸看看…", "Use Premortem on…"): do the method on their matter directly, without opening the dictionary.
---

# AI magic words

A magic word (魔法词) is the established name of a method, used in a prompt in place of explaining the method each time: "用第一性原理审视这个方案" instead of a paragraph of steps. The call is the name plus the task; context the conversation already has is not restated. "Magic word" is a memorable collective name, not an academic theory.

The person keeps their own dictionary: a Markdown file, one `## ` section per word. The dictionary is the only place entries are kept.

## What counts

A word belongs in a dictionary only when all of these hold:

- It is the established name of a theory, method or practice principle, with a native original term and a source that can be located. A name you made up, or a paraphrase that only sounds like a term, does not count.
- Naming it stands in for a paragraph of steps: the model knows what to do from the name alone. An everyday action ("仔细检查", "分步骤做") is not a magic word, however useful.
- It is not already in the dictionary under another name. A synonym or a common translation joins the existing entry as an alias; a concept with a different meaning keeps its own entry.

When a word fails one of these, say which and do not add it. Asking what a word means is not a request to add it.

## The config

Every agent that carries cantrip reads one file: `$XDG_CONFIG_HOME/cantrip/config.json`, or `~/.config/cantrip/config.json` when `XDG_CONFIG_HOME` is unset.

```json
{ "dictionary": "/absolute/path/to/magic-words.md", "ledger": "/absolute/path/to/ledger.jsonl" }
```

- `dictionary`: optional; absent, the starter dictionary that ships beside this skill, in `../../dictionary/` from this file's directory: `starter.md` (Chinese) when `language` is `zh`, else `starter.en.md` (English). Each is compiled for its own language, so their entries differ; neither is a translation of the other, and an entry is not carried from one to the other by translating it. A dictionary that is set is used alone; the two are never merged. `ledger`: optional; absent, `ledger.jsonl` beside the config. `language`: optional, `zh` or `en`; the language of the starter dictionary and of the sentences cantrip fills into the prompt (`Set the cantrip dictionary path: `, `Change the cantrip config: `, or their Chinese forms). Absent, the system locale decides, English unless it is Chinese; write `"language": "zh"` when the person writes in Chinese and those sentences come in English. The environment variables `CANTRIP_DICTIONARY`, `CANTRIP_LEDGER` and `CANTRIP_LANGUAGE` override the file.
- Asked to show the config, or what can be changed: list every key with its value now (the default in effect when unset, and any environment variable overriding it) and what it decides, in the language the person wrote in; then ask what to change. Change nothing until told.
- To set or change it: expand `~`, check the dictionary file exists and has `## ` sections, then write the file, keeping keys not being changed. Say what was written. The change applies from the next turn, no restart.
- `starterSeen`: the starter names the person already had when they took their own dictionary. Starter entries outside both their dictionary and this list are newer ones: cantrip offers them as cues marked +, and adopting one adds its section to their dictionary as written. A word they deleted stays deleted, because it is in this list.

## Starting from the starter dictionary

The starter file is replaced on every plugin update, so it is never edited in place.

- To add or revise an entry while no dictionary is set: copy the starter file to `magic-words.md` in the config directory, set `dictionary` to the copy and `starterSeen` to every entry name in it, then make the change in the copy. Say what was written.
- When asked what the starter dictionary has that theirs lacks: list the starter entries in neither their dictionary nor `starterSeen`, with each one's call sentence. Add only the ones they pick, each section as written in the starter file.

## Usage stats

What the measure is: how often the person names a word unprompted. A prompt sent right after adopting a cantrip cue for that word (same session, within an hour, per the ledger) is counted apart as adopted, not as spontaneous.

When asked how the words are used, run the script that ships beside this skill, at `../../stats/usage.py` from this file's directory:

```
python3 <plugin>/stats/usage.py scan     # read new session lines (Claude Code and Codex), append hits
python3 <plugin>/stats/usage.py report   # scans first, then the table: calls, sessions, times cued and times the next prompt followed the cue, adopted, last call, words unused for 60 days, words cued 5+ times and never followed
python3 <plugin>/stats/usage.py check    # entries whose call sentence does not name the entry
```

It reads the dictionary from the config and keeps its hits and read offsets in `usage/` beside config.json; sessions are only read. The first scan reads every session on the machine and can take minutes. A hit keeps the word, time, session and origin, never the prompt text. Report the table as it comes; a count says a word was used, not that using it helped. Run `check` after adding or revising an entry: a call sentence that does not name its word teaches another phrase.

## Reviewing the cues

The ledger is the config's `ledger` path, plus one file per session in the folder of the same name without `.jsonl`. Its rows:

- `judged`: one per turn. `words` are the cues drawn, each with its `level` and `here` (the line on the matter at hand); `held` names the words withheld and why (`said`: in the prompt just sent; `passed`: shown earlier and not taken). Empty `words` is a quiet turn.
- `failed`: the call gave no judgment; `reason` says why.
- `adopted`: a cue was pressed. `said`: dictionary words in a prompt the person sent; `unprompted` are those cantrip had not just shown; `verbatim`, present when a pressed word is in it, is true when the prompt was sent exactly as the press filled it, with nothing of the person's own. In a review, report how many adopted sends were verbatim (a high share means the row is standing in for their thinking), and how many of the words they sent were `unprompted` against those the row had shown, over time. Report counts, not a verdict on what they remember: a press does not show a word was forgotten.
- `labelled`: the person's verdict on a judged row.

When asked to review the cues, take about ten `judged` rows from the last week that have no `labelled` row, at least a third of them quiet turns. For each, show when it was, the cues with their lines or that the row was quiet, and enough of that turn for the person to recognise it (the session's transcript at that time, under `~/.claude/projects/`). Ask for one verdict per row, then append it to `labels.jsonl` in the ledger folder:

```json
{ "at": "<now, ISO>", "event": "labelled", "session": "<the row's session>", "judgedAt": "<the row's at>", "verdict": "right | unwanted | wrong-word | missed", "word": "<the word meant, when there is one>" }
```

`unwanted`: a cue was shown and none was needed. `wrong-word`: another word fitted. `missed`: the row was quiet and a word fitted. After the last row, give the count of each verdict and the `failed` rows by reason, then what the counts say:

- Fewer than ten rows labelled, or fewer than three quiet turns among them: say the evidence is too thin, and conclude nothing.
- Two kinds of error are counted: cues not wanted (`unwanted` plus `wrong-word`) and cues missed (`missed`). More of the first says the judging is loose; more of the second says it is strict.
- When an earlier review exists (labels from an earlier day), compare with the latest one, ten rows against ten: neither kind higher is no worse; one kind higher is worse in that kind; one higher and one lower cannot be ranked from the counts, so say that. With so few rows a difference of one is not a finding; say so.

The labels are the only view of missed cues, and what they suggest for the judging rules or an entry's sticking point is the person's to decide: say it, change nothing.

## An entry

The heading reads `卡点：中文名（Original）`: the sticking point the method helps with, then its Chinese name, then the original term. An entry written in English reads `Sticking point: Name (Other term)`, with `: ` as the separator and the labels `Call`, `Core`, `Sticking point` and `Aliases` (`- **Aliases**: A, B`) in place of 一句调用, 方法内核, 适用卡点 and 别名; one dictionary may hold both kinds, and an entry is written in the language the person will call it in, never translated for them. The body carries:

- **中文名称、母语原词与语种**: the name, the term in the language it originated in, that language, and whether it is a theory, method or practice principle. Habitual alternative names go on a line `**别名**：甲、乙`.
- **方法内核**: one sentence on what action the method carries out, understood on its own, at most 38 Chinese characters (150 characters in English). Cantrip shows this sentence under a word the person has not used yet, so it holds only the action: a limit or condition is written into 常见误用, as the misuse it guards against.
- **适用卡点** (`Sticking point` in English; optional): one sentence on what being stuck looks like, when the heading's short form is not enough. An older entry may carry both under 适用卡点与方法内核, sticking point first; when revising one, split it.
- **一句调用**: the name plus a task, as an example of how the person calls it. When the word is adopted, cantrip shows it in the status line as `比如“…”` and never fills it in: a press fills the name alone, and what to use it on is the person's to write.
- **执行标志** and **常见误用**: how to tell the method actually carried out from the term merely performed.
- **来源与效果**: the checked source, models and cases where it was tried; with no evidence, say the effect is unverified.

## Rules for the original term and its source

- A translated name must correspond strictly to the native term: reading it leads back to that one method, no wider and no narrower. The model recalls the method from its name, so a name that points to another concept calls another method. Take the translated name from a published translation of the source, or one its author or a standards body uses, and say where it was read; when none is found, test it by back-translation: give a model the translated name alone and ask for the original term, a few times on each model the name will be used with. A name that comes back as the original term every time may be used, with the date, models and result recorded; one that comes back as another term, is not recognized, or wavers gives way to the native term, and the translated saying is listed as an alias only. The test shows the name leads back to the term, not that calling it works.
- Every entry, new or old, gives the Chinese name, the native original term, its language and a locatable source. The native term is in the language the term came from, not inferred from the author's nationality. A non-English term keeps its original language, with the common English name listed separately; a term coined in Chinese stays Chinese, with no invented English.
- Check the term and its meaning in the original text. A common English rendering, your own translation or a similar idea is not the original term. Keep apart the source of the term, earlier precedents of the idea, and evidence of who coined it; when the coiner is not established, do not assign one.
- When explaining a word in conversation, give the verified original term, its language and a locatable source, and unpack the meaning from the original term. Distinguish historical wording, the modern name and the common translation. Say plainly when the source or the reading of the term is unverified; never invent an etymology. When the person simply uses a word to call a task, do not explain it again.
- A source recalled from memory is not verified. Call a term or source verified only after opening the text in this session, and name where it was read (the page, section or URL); otherwise say it is unverified.
- Verifying the source and meaning of a term is separate from evidence that calling it works with an AI. Without an experiment, do not claim the call is effective.
- When the standard for entries changes, apply it to every existing entry, not only the template or new ones; list each gap that cannot be checked.
