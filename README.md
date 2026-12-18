# Cantrip · 锦囊

**English** · [简体中文](README.zh-CN.md)

A Claude Code mod, with a skill that Codex carries too, that helps you build a working vocabulary of method names. When a turn ends, it shows above the prompt up to three names from your dictionary: methods that fit the matter at hand and that you have not brought up. Adopting one puts its name in the prompt box, and you write the rest. Nothing is sent for you, and nothing enters the conversation unless you send it.

## Build your dictionary in conversation

In Claude Code or Codex, share a passage or screenshot and ask “Are there any magic words here?” The [skill](skills/magic-words/SKILL.md) looks for a method you could call by name. It checks the original source, compares the method with your dictionary and shows how to use it. A preview can have no new words. Ask for a comparison with and without a word to try it on one task.

Say “add it” for one clear suggestion, “add only the second” or “add all” for a list. Only selected, verified additions go into your file. A question about one item focuses the next reply on that item. Cancelling or switching tasks ends the selection. To use a method, just ask “Run a premortem on this plan.”

You can also ask to add an alias, merge one entry into another, remove just an alias, or restore a named method. Merging keeps the destination name and example. If a removed entry has to be reconstructed, old notes may be unavailable. Keep a backup if you need them.

## Your thinking stays yours

Cantrip names a method you have not thought of. It never writes what to use the method on, or why: that part is the thinking the method is meant to sharpen, and it stays with you. So a press fills the name, without even a verb, and stops. The row never offers a next prompt ready to send, because accepting one would leave you nothing to think through. When you press, the status line shows a call sentence as an example (`e.g. Run a premortem on this plan`), for you to write your own from: the entry's own, or for a word not in your dictionary one the model writes with a general object; with no example it says what the method does (`i.e. …`); it is never typed in, and it clears when you send. When the row first offers cues after a prompt of yours, the status line says it in one line, such as `Idea Borrow the method. Keep the thinking.` Cantrip does not guess what you remember, and never hides a cue to train you; success is not needing the row, and a review of the ledger shows how many words you brought up yourself and how many the row had shown you. The ledger also notes each prompt that was the name alone or the example copied whole.

The aim is the right method named at the right moment. Every turn's judgment, each adoption and each dictionary word you send are written to a ledger, so the cues can be checked afterwards; a name coming to you unprompted after a few cues is the longer-term gain.

![A real session: a test is fixed, a cue is opened and pressed, the person writes what to use it on and sends it, then a quiet turn](demo/demo.en.gif)

One real session at 80 columns, played by `demo/drive.py`; the working stretches run six times faster. A failing test is fixed and the row offers its cues, with the idea in the status line; `more` shows what each method does; a press fills the name alone and shows the entry's call below as an example; the person writes what to use it on and sends it, and a plain "that will do" leaves the row quiet. Which words are cued is the model's call on the run. [Chinese row](demo/demo.zh.gif).

## Names

- **Cantrip**: in tabletop role-playing games, a minor spell cast at will with no preparation, because "repeated practice has fixed the spell in the caster's mind" (D&D SRD 5.1, Spellcasting).
- **锦囊**: 李贺 carried one and dropped in a note whenever something came to him (李商隐《李贺小传》："背一古破錦囊，遇有所得，即書投囊中"); 孔明 gave 赵云 three, each holding a plan to use in turn (《三国演义》第五十四回).

## Setup

The row above the prompt is a [mod](https://code.claude.com/docs/en/plugins/mods/overview.md): it needs Claude Code 2.1.287 or later in the terminal, or 2.1.286 or later in the Desktop app's Code tab, and an organization's managed settings can turn mods off. The cues are judged by a call the changelog first shows in 2.1.301; on a build without it the row says `cues need a newer Claude Code`. Without them the skill still works.

The skill uses Python 3 for dictionary checks and statistics. Its [file editor](stats/edit.py) uses POSIX file locks (macOS and Linux). Allow the agent to run it locally and access the selected file.

Install it globally (user scope, every project) in each agent you use.

```
claude plugin marketplace add maxzyma/cantrip --scope user
claude plugin install cantrip@cantrip --scope user
```

```
codex plugin marketplace add maxzyma/cantrip
codex plugin add cantrip@cantrip
```

To try a working copy in one Claude session instead: `claude --plugin-dir <path to this folder>`.

Every agent reads one config file, `~/.config/cantrip/config.json` (`$XDG_CONFIG_HOME/cantrip/config.json` when that is set). It is read each turn, so a change applies on the next answer with no restart.

```json
{ "dictionary": "/absolute/path/to/magic-words.md" }
```

| Key | What it is |
| --- | --- |
| `dictionary` | Absolute path of a Markdown file with one `## ` section per method name. Unset: the starter dictionary that ships with cantrip, in your `language`. |
| `ledger` | Absolute path of the JSONL ledger. Unset: `ledger.jsonl` beside the config. Each session writes its own file, `<ledger without .jsonl>/<session id>.jsonl`. The rows hold a line about the task at hand, so keep the ledger out of public repositories. |
| `language` | `zh` or `en` (any BCP 47 tag; only its language part is read). It decides the language of the row above the prompt, of what cantrip fills into the prompt for you to finish, and which starter dictionary is used. Unset: the system locale (`LC_ALL`, `LC_MESSAGES`, `LANG`), and English when that is not Chinese. |
| `starterSeen` | Starter names you had when you made the configured copy. |
| `starterSeenByDictionary` | History for other paths, maintained by the skill when switching dictionaries. |

`CANTRIP_DICTIONARY`, `CANTRIP_LEDGER` and `CANTRIP_LANGUAGE` override the file. When the dictionary cannot be read, the row above the prompt says so and offers `set dictionary`, which fills `Set the cantrip dictionary path: ` (`设置锦囊词典路径：` in Chinese) into the prompt; add the path and send it, and the skill writes the file. Writing the file by hand works the same.

The starter dictionary holds method names, each with its original term and a source that was opened and read. It comes in Chinese (`dictionary/starter.md`, 25 names) and in English (`dictionary/starter.en.md`, 23 names); `language` picks one. The English one is compiled for English, not translated: most names are shared, some belong to one language only. It works with no config at all, and updates with the plugin. A dictionary you set is used alone; the two are never merged.

The first authorized change to a starter dictionary makes a personal copy, `magic-words.md` beside config.json. The skill records the original names, points `dictionary` at the copy and leaves the plugin files intact. If you already use a personal file, changes go there. Ask what the starter has that yours lacks to see eligible additions. To switch files, say which dictionary to use. An environment override still wins.

When you delete a word through the skill, a comment at the top of the dictionary keeps its names so it stays out of suggestions. Deleting the last entry also records a checksum of the remaining text. Keep that comment intact and use the skill to add the next entry to an empty dictionary. Usage history stays in place. The editor checks for changes before writing and reads the result back. Avoid editing the file in another program during a write. Outside editors can ignore file locks.

These excerpts show the heading and call. See the [starter](dictionary/starter.en.md) for complete entries.

```markdown
## 重新推导：第一性原理（First Principles）

- **一句调用**：用第一性原理审视这个方案。
```

An entry may be written in English instead, and one dictionary may mix the two: each entry is read on its own. The separator is then `: `, the other term goes in ordinary parentheses, and the labels are `Call`, `Core` and `Aliases`.

`方法内核` (`Core`) is one sentence on what the method does, at most 38 Chinese characters or 150 in English: the opened row shows it under a word you have not used yet.

```markdown
## Narrow the search: Minimal Reproducible Example (MRE)

- **Call**: Build a minimal reproducible example for this bug.
```

## Language

- A cue shows its entry as you wrote it. Nothing is translated, so a mixed dictionary gives a mixed row.
- The row's own text follows `language`: `✦ Cantrip … settings` in English, `✦ 锦囊 … 设置` in Chinese. The examples below show the English row.
- `language` decides three things: the row's own text, the sentence filled into the prompt when you change the dictionary path, and which starter dictionary is used while you have none of your own. On a Mac the terminal's locale is often `en_US.UTF-8` whatever language you use; set `"language": "zh"` for Chinese.

## What it does

A row above the prompt stays up for the whole session. After an answer it may read:

```
✦ Cantrip   ◇ 提前找失败 → 事前验尸   ◇ 检验依赖条件 → 反事实推理   ◇ 缩小排查范围 → 最小可复现实例?   settings
```

- ✦ Cantrip leads the row: the star in cantrip's own color, the name in bold. Everything after it is dim except the method names and the colored marks.
- Each cue starts with how much the next step needs it: ◆ (needed: likely wrong without it), ◇ (useful: clearly better with it). Then comes the name. A word you have not yet typed on your own three times carries, before the name, one line on what it would give for the matter at hand; after that it shows its name alone. When the terminal is too narrow for the row, those lines are dropped first, starting from the lowest-ranked cue, then the lowest-ranked cues themselves; one cue always stays, so the row never wraps. When opening would show more, because the row left something out or a word you have not used yet has a sentence on what it does, `more` appears beside `settings`: it opens one row per cue, with the line whole and, beneath a word you have not used yet, the entry's sentence on what the method does (for a `?` name, which has no entry, the model's sentence); `less` closes it. Click a cue to adopt it: the name is copied and filled into the prompt, never sent, and its call sentence shows in the status line as an example; what to use it on is yours to write. The row stays; the adopted cue turns ✓. A cue underlines under the pointer. There are no hotkeys, so typing into the prompt never adopts anything. `settings`, at the right edge, opens the row's settings in place of the cues: `language` with `auto`, `zh` and `en` (the one in use in brackets; a press writes it to config.json), the dictionary's file name with `change`, which fills `Set the cantrip dictionary path: ` (`设置锦囊词典路径：` in Chinese) for you to add the path and send, and `close`. A draft already in the prompt is kept: `change` asks you to send or clear it first.
- With no cues the row says where it is: `cues appear here after each turn` before the first answer, `matching after this turn` while a turn runs, `matching…` while matching, `no cue fits this turn` when nothing fits.
- When you send a prompt, the last cues stay, dimmed and still clickable, until the new turn's are matched.
- A turn you did not open, such as a background task's notification, is judged too, with the cues still on the row: the row then holds the best for now, keeping a cue you pressed, and the status line is left as it was. `hooks/turns.test.ts` plays this path, and a judgment that lands late.
- Matching runs after the turn has ended, as one question put to the session's own model after the whole conversation, so it reads from the conversation's prompt cache. The model names up to three methods, each with a band and one line on what it gives here. A method is named only when the conversation holds a concrete object for it, the next step is where it applies, and something would be missed without it.
- The program decides what is drawn. A word in the prompt you just sent is held back, since you already have it in mind. A word shown earlier in the session and not taken is not shown again. A pick with no line on the matter at hand is dropped.
- The line before a name is written by the model. It is cut to 32 cells, drawn dim, and never filled into the prompt.
- A name is shown as listed only when the dictionary has it. That is checked by the program, not taken from the model. One name outside the dictionary may take the last place beside listed ones, marked ?: not in your dictionary, its source not checked. Pressing `?` saves nothing. Pressing `+` imports the displayed starter section only if it and the selected file still match. If the import fails the status line says why. A ✓ records a press even when the import failed.

The plugin also carries one skill, `magic-words` (`cantrip:magic-words` in Claude Code): what magic words are, how a dictionary entry is laid out, the rules for an entry's original term and source, and the config file. Claude and Codex load it when you look up, explain, add or revise a word, or set the config. Codex has no row above the prompt; it gets the skill and the same config.

## Usage stats

`stats/usage.py` counts how often each dictionary word appears in what you typed, in Claude Code (`~/.claude/projects`) and Codex (`~/.codex/history.jsonl`). A prompt you sent right after adopting a cue for that word is counted apart, so the measure stays spontaneous use. The report also reads cantrip's ledger: per word, how often it was cued and how often your next prompt in that session named it (before the next cue, within an hour), then the words cued five times or more and never followed. A next prompt naming a cued word also counts words you were about to say anyway, so read that column beside the adoptions. Ask either agent how your words are used and the skill runs it, or run it yourself:

```
python3 stats/usage.py report
```

Hits and read offsets live in `usage/` beside config.json; sessions are only read, and no prompt text is stored. `--dictionary`, `--data` and `--state` point it elsewhere, so a second store (a scheduled job, say) keeps its own offsets and never double-counts this one. `python3 stats/usage.py check` lists missing examples and calls that omit the primary name. An alias alone fails this check.

## Development

The [personal dictionary specification](SPEC.md) (in Chinese) defines the [user interactions](SPEC.md#protocol), [skill triggers](SPEC.md#skill) and [acceptance tests](SPEC.md#acceptance).

```
claude plugin validate .
claude plugin test .
python3 -B -m unittest discover -s stats
python3 -B -m unittest discover -s demo
```

For live skill checks see the [test inputs, observed results and remaining cases](demo/README.md). Before a release that changes the row or the judgment, run the end-to-end check in a fresh private directory.

```
python3 demo/drive.py <dir>
```

It plays one session in a real Claude Code, holding this checkout of cantrip and none of your other settings or plugins: a failing test in `demo/project` is fixed, the row is opened with `more`, the top cue is pressed, a few words of the person's own are added after the name and it is sent, then a plain confirmation is sent. On the screen it checks that the status line said the idea with the first turn's cues and again with the next turn's (skipped when the model left that turn quiet), showed an example once a cue was pressed, and was cleared by sending a prompt. A quiet turn clearing it is not seen there, since every turn starts with the person's own prompt, which clears it first. It then reads that session's ledger and checks that a turn was judged, a cue was drawn, pressed and sent with the person's own words, the last turn stayed quiet and no call failed. It needs `tmux`, spends a few model turns, and which words are cued is the model's call on that run, so one pass is evidence, not proof. Claude Code asks once whether to trust a new folder: give a `<dir>` you have trusted before, or answer it in the pane (`tmux -S <dir>/tmux.sock attach`). `--width` sets the terminal's columns (80 by default). The recordings above came from `--record <file.cast>` (with `--language` and `--press <name>`), then `python3 demo/trim.py <file.cast> <trimmed.cast>` and [agg](https://github.com/asciinema/agg). `demo/setup.sh` lays the same session out for you to play by hand; `demo/check.py <dir>` checks it afterwards.

## License

MIT. See [LICENSE](LICENSE).
