# Cantrip · 锦囊

A Claude Code mod, with a skill that Codex carries too, that helps you build a working vocabulary of method names. When a turn ends, it shows above the prompt up to three names from your dictionary that fit the next turn. Adopting one copies the name and fills its call sentence into the prompt box. Nothing is sent for you, and nothing enters the conversation unless you send it.

The aim is the right method named at the right moment. Cues and adoptions are written to a local ledger, so how often a cue was followed can be measured; a name coming to you unprompted after a few cues is the longer-term gain.

## Names

- **Cantrip**: in tabletop role-playing games, a minor spell cast at will with no preparation, because "repeated practice has fixed the spell in the caster's mind" (D&D SRD 5.1, Spellcasting).
- **锦囊**: 李贺 carried one and dropped in a note whenever something came to him (李商隐《李贺小传》："背一古破錦囊，遇有所得，即書投囊中"); 孔明 gave 赵云 three, each holding a plan to use in turn (《三国演义》第五十四回).

## Setup

The row above the prompt is a [mod](https://code.claude.com/docs/en/plugins/mods/overview.md): it needs Claude Code 2.1.287 or later in the terminal, or 2.1.286 or later in the Desktop app's Code tab, and an organization's managed settings can turn mods off. Without them the skill still works.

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
| `ledger` | Absolute path of the JSONL ledger. Unset: `ledger.jsonl` beside the config. |
| `language` | `zh` or `en` (any BCP 47 tag; only its language part is read). It decides the language of the row above the prompt, of the sentence cantrip fills into the prompt for you to finish, and which starter dictionary is used. Unset: the system locale (`LC_ALL`, `LC_MESSAGES`, `LANG`), and English when that is not Chinese. |
| `starterSeen` | Starter names you already had when you took your own dictionary. Written by the skill; see below. |

`CANTRIP_DICTIONARY`, `CANTRIP_LEDGER` and `CANTRIP_LANGUAGE` override the file. When the dictionary cannot be read, the row above the prompt says so and offers `set dictionary`, which fills `Set the cantrip dictionary path: ` (`设置锦囊词典路径：` in Chinese) into the prompt; add the path and send it, and the skill writes the file. Writing the file by hand works the same.

The starter dictionary holds method names, each with its original term and a source that was opened and read. It comes in Chinese (`dictionary/starter.md`, 25 names) and in English (`dictionary/starter.en.md`, 23 names); `language` picks one. The English one is compiled for English, not translated: most names are shared, some belong to one language only. It works with no config at all, and updates with the plugin. A dictionary you set is used alone; the two are never merged.

To change an entry, ask either agent to add or revise a word: the skill copies the starter file to `magic-words.md` beside config.json, points `dictionary` at the copy, and records the names it held in `starterSeen`. The plugin's own file is never edited, since an update replaces it. When a later version adds starter entries, one can be cued the way an unlisted name is: one at most, beside your own words, marked + because its source was checked. Adopting it adds its section to your dictionary. A word you deleted is not offered again. To see them all at once, ask what the starter dictionary has that yours lacks.

A dictionary section looks like this. The heading may put the sticking point before the name, and the original term in full-width parentheses after it; the call sentence is what an adoption fills in.

```markdown
## 重新推导：第一性原理（First Principles）

- **一句调用**：用第一性原理审视这个方案。
```

An entry may be written in English instead, and one dictionary may mix the two: each entry is read on its own. The separator is then `: `, the other term goes in ordinary parentheses, and the labels are `Call`, `Core` and `Aliases`.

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
- Each cue starts with how much the next turn needs it: ◆ (score 90 or more: likely wrong without it), ◇ (80–89: clearly better with it). Then the sticking point and the name. When the terminal is too narrow for the row, sticking points are dropped first, starting from the lowest-ranked cue, then the lowest-ranked cues themselves; one cue always stays, so the row never wraps. Click a cue to adopt it: the name alone is copied, and its call sentence is filled into the prompt, never sent. The row stays; the adopted cue turns ✓. A cue underlines under the pointer. There are no hotkeys, so typing into the prompt never adopts anything. `settings`, at the right edge, opens the row's settings in place of the cues: `language` with `auto`, `zh` and `en` (the one in use in brackets; a press writes it to config.json), the dictionary's file name with `change`, which fills `Set the cantrip dictionary path: ` (`设置锦囊词典路径：` in Chinese) for you to add the path and send, and `close`. A draft already in the prompt is kept: `change` asks you to send or clear it first.
- With no cues the row says where it is: `cues appear here after each turn` before the first answer, `matching after this turn` while a turn runs, `matching…` while matching, `no cue fits this turn` when nothing scored high enough.
- When you send a prompt, the last cues stay, dimmed and still clickable, until the new turn's are matched.
- Matching runs after the turn has ended, on a small model, with your last message and the assistant's final answer. Up to three names scoring 80 or more are shown; a cue that only roughly fits is left out.
- The score is the model's own estimate, not a measured probability. It sorts and filters the cues, and picks ◆ or ◇; the ledger keeps the number.
- A name is shown as listed only when the dictionary has it. That is checked by the program, not taken from the model. One name outside the dictionary may take the last place beside listed ones, when it scores high enough, marked ?: not in your dictionary, its source not checked. A newer starter entry takes that place first, marked +; adopting it adds it to your dictionary.

The plugin also carries one skill, `magic-words` (`cantrip:magic-words` in Claude Code): what magic words are, how a dictionary entry is laid out, the rules for an entry's original term and source, and the config file. Claude and Codex load it when you look up, explain, add or revise a word, or set the config. Codex has no row above the prompt; it gets the skill and the same config.

## Usage stats

`stats/usage.py` counts how often each dictionary word appears in what you typed, in Claude Code (`~/.claude/projects`) and Codex (`~/.codex/history.jsonl`). A prompt you sent right after adopting a cue for that word is counted apart, so the measure stays spontaneous use. The report also reads cantrip's ledger: per word, how often it was cued and how often your next prompt in that session named it (before the next cue, within an hour), then the words cued five times or more and never followed. Ask either agent how your words are used and the skill runs it, or run it yourself:

```
python3 stats/usage.py report
```

Hits and read offsets live in `usage/` beside config.json; sessions are only read, and no prompt text is stored. `--dictionary`, `--data` and `--state` point it elsewhere, so a second store (a scheduled job, say) keeps its own offsets and never double-counts this one. `python3 stats/usage.py check` lists entries whose call sentence does not name the entry. It needs Python 3.

## Not built yet

- Writing a full, source-checked dictionary entry when an unlisted name outside the starter dictionary is adopted.

## Development

```
claude plugin validate .
claude plugin test .
python3 stats/test_usage.py
```

`eval/cases.json` holds fixed turns and the names from the starter dictionary judged to fit the next one (an empty list: nothing should be cued). The eval always scores against the starter dictionary, whatever dictionary is configured, so its results can be reproduced from this repository. To score the matcher on them, five runs each:

```
CANTRIP_EVAL=1 claude -p --plugin-dir . "/cantrip-eval $PWD/eval/cases.json 5 $PWD/eval/results/<date>.json"
```

It prints each run's picks with their scores, then hits and precision at score thresholds from 0 to 90. `/cantrip-eval` exists only when `CANTRIP_EVAL` is set.

## License

MIT. See [LICENSE](LICENSE).
