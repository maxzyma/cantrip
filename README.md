# Cantrip · 锦囊

A Claude Code mod that helps you build a working vocabulary of method names. When a turn ends, it shows above the prompt up to three names from your own dictionary that fit the next turn. Adopting one copies its call sentence and fills the prompt box. Nothing is sent for you, and nothing enters the conversation unless you send it.

The aim is that a name you were cued a few times starts coming to you unprompted. Cues and adoptions are written to a local ledger so that can be measured.

## Names

- **Cantrip**: in tabletop role-playing games, a minor spell cast at will with no preparation, because "repeated practice has fixed the spell in the caster's mind" (D&D SRD 5.1, Spellcasting).
- **锦囊**: 李贺 carried one and dropped in a note whenever something came to him (李商隐《李贺小传》："背一古破錦囊，遇有所得，即書投囊中"); 孔明 gave 赵云 three, each holding a plan to use in turn (《三国演义》第五十四回).

## Setup

```
claude --plugin-dir <path to this folder>
```

Then set two options for the plugin in `/config`:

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

- Matching runs after the turn has ended, on a small model, with your last message and the assistant's final answer.
- A name is shown as listed only when the dictionary has it. That is checked by the program, not taken from the model.
- A name outside the dictionary appears only when nothing listed fits, one at most, marked as unverified.
- Prompts under 12 characters are skipped. Cues clear when you send the next prompt.
- Press a cue's number after `ctrl+x tab`, or click it, to adopt.

## Not built yet

- Skipping names you already use unprompted, and preferring names long unused.
- Writing a full, source-checked dictionary entry when an unlisted name is adopted.
- A small bundled dictionary for people who have none.

## Development

```
claude plugin validate .
claude plugin test .
```
