# Working on cantrip

## Invariants

Every design starts from these. Name the ones a change touches and derive the mechanism from them; recommend one design, and ask only where a real trade-off between them remains.

- **Nothing is done for the person.** Cues fill the prompt box and are never sent. A dictionary entry is written only when the person acts: adopting a + (starter) cue, or asking an agent to add or change a word.
- **One dictionary in use.** It is the person's own file, read and edited directly. The starter dictionary is used only when none is set, and the two are never merged.
- **The person's choices stand.** An update never overwrites their dictionary, and a word they deleted is not offered again.
- **Whether a word is listed is decided by the program.** The model only proposes names and scores.
- **An entry is shown as the person wrote it.** Nothing is translated. `language` decides the row's own text, the sentence filled into the prompt, and which starter dictionary is used. Every string the row draws lives in `TEXT` in `hooks/register.tsx`, in each language.
- **A setting with a few known values is set by one press in the row.** Only a value that must be typed (a path) goes through a sentence filled into the prompt.

## The row above the prompt

Every cell of the row is taken from the cues: it never wraps, so added text pushes cues out.

- A marker or status is as short as it can be read: one colored cell for a marker (◆ ◇ before the name, + ? after it, ✓ once adopted), in a theme color key so it follows light and dark; a short phrase for a status.
- Before adding or lengthening text in the row, count its cells with `cells()` in `hooks/layout.ts` and check how three typical cues fit at 80 columns.
- A new marker goes through `lead()` or `marker()` in `hooks/layout.ts`, so the width the layout counts is the width drawn.

## The dictionary layout

`hooks/dictionary.ts` and `stats/usage.py` both read it, each entry on its own, in its Chinese and English forms. A label or separator added to one goes into the other, with a test on each side.

## Two hosts, one folder

Codex loads `hooks/hooks.json` from a plugin by default and rejects the `modules` key Claude Code reads there. `.codex-plugin/plugin.json` therefore declares an empty `hooks` of its own; keep it.

## Releasing

Every change in behavior bumps the version in both `.claude-plugin/plugin.json` and `.codex-plugin/plugin.json`: a plugin update pulls new code only when the version changes. Run the checks in the README's Development section first.
