# Cantrip · 锦囊

A Claude Code mod that helps you build a working vocabulary of method names. When a turn ends, it shows above the prompt up to three names from your own dictionary that fit the next turn. Adopting one copies its call sentence and fills the prompt box. Nothing is sent for you, and nothing enters the conversation unless you send it.

The aim is that a name you were cued a few times starts coming to you unprompted. Cues and adoptions are written to a local ledger so that can be measured.

## Names

- **Cantrip**: in tabletop role-playing games, a minor spell cast at will with no preparation, because "repeated practice has fixed the spell in the caster's mind" (D&D SRD 5.1, Spellcasting).
- **锦囊**: 李贺 carried one and dropped in a note whenever something came to him (李商隐《李贺小传》："背一古破錦囊，遇有所得，即書投囊中"); 孔明 gave 赵云 three, each holding a plan to use in turn (《三国演义》第五十四回).

## Setup

Install for every session:

```
/plugin install cantrip --marketplace maxzyma/cantrip
```

The repository is private, so git on this machine must be able to clone it. To try a working copy for one session instead: `claude --plugin-dir <path to this folder>`.

Until a dictionary is set, the row above the prompt says so and offers 设置词典, which fills `/config cantrip.dictionary=` for you to complete with the path. The plugin's two options are in `/config`:

| Option | What it is |
| --- | --- |
| Dictionary file | Absolute path of a Markdown file with one `## ` section per method name. Empty: no cues. |
| Ledger file | Absolute path of the JSONL ledger. Empty: `~/.config/cantrip/ledger.jsonl`. |

A dictionary section looks like this. The heading may put the sticking point before the name, and the original term in full-width parentheses after it; the call sentence is what an adoption fills in.

```markdown
## 重新推导：第一性原理（First Principles）

- **一句调用**：用第一性原理审视这个方案。
```

## What it does

After each answer, a row above the prompt may read:

```
锦囊   提前找失败 → 事前验尸 · 82   检验依赖条件 → 反事实推理 · 72   设置
```

- 锦囊 leads the row in bold, in its own color, so it reads as the mod's name; everything after it is dim except the method names.
- Each cue is the sticking point, then the name, then a match score from 0 to 100. Click a cue to adopt it: its call sentence is copied and filled into the prompt, never sent. There are no hotkeys, so typing into the prompt never adopts anything. 设置 opens `/config`.
- Matching runs after the turn has ended, on a small model, with your last message and the assistant's final answer. Up to three names scoring 70 or more are shown; when nothing does, there is no row.
- The score is the model's own estimate, not a measured probability. It sorts and filters the cues.
- A name is shown as listed only when the dictionary has it. That is checked by the program, not taken from the model. A name outside the dictionary appears only when nothing listed fits, one at most, marked 清单外，未核实.
- Cues clear when you send the next prompt.

The plugin also carries one skill, `cantrip:magic-words`: what magic words are, how a dictionary entry is laid out, and the rules for an entry's original term and source. Claude loads it when you look up, explain, add or revise a word.

## Not built yet

- Skipping names you already use unprompted, and preferring names long unused.
- Writing a full, source-checked dictionary entry when an unlisted name is adopted.
- A small bundled dictionary for people who have none.

## Development

```
claude plugin validate .
claude plugin test .
```

`eval/cases.json` holds fixed turns and the names judged to fit the next one (an empty list: nothing should be cued). To score the matcher on them, five runs each:

```
CANTRIP_EVAL=1 claude -p --plugin-dir . "/cantrip-eval $PWD/eval/cases.json 5 $PWD/eval/results/<date>.json"
```

It prints each run's picks with their scores, then hits and precision at score thresholds from 0 to 90. `/cantrip-eval` exists only when `CANTRIP_EVAL` is set.
