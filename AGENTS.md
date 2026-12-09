# Working on cantrip

## Invariants

Every design starts from these. Name the ones a change touches and derive the mechanism from them; recommend one design, and ask only where a real trade-off between them remains.

- **The thinking stays the person's.** A cue offers a method's name; what to use it on, and why, is the person's to decide and write. A press fills `用<name>` (`Use <name> `) and nothing more: no object, no goal, nothing the model wrote about the matter at hand. A sentence ready to send would turn the cue into a predicted prompt, and the person would stop doing the very thinking the method is there to sharpen. The ledger marks a prompt sent as filled, with nothing of the person's own (`verbatim`), so a review can tell whether the row is standing in for their thinking. Any change that writes more of the prompt for them breaks this.
- **Nothing is done for the person.** A press fills the prompt box and never sends. A dictionary entry is written only when the person acts: adopting a + (starter) cue, or asking an agent to add or change a word.
- **One dictionary in use.** It is the person's own file, read and edited directly. The starter dictionary is used only when none is set, and the two are never merged.
- **The person's choices stand.** An update never overwrites their dictionary, and a word they deleted is not offered again.
- **A cue answers one question: which method fits the matter at hand that the person has not thought of.** Not which word they will say next. It needs three things at once: the method fits, the person knows what it gives, and they have not recalled it. With none, the row stays quiet.
- **A cue never takes a turn from the work at hand.** What the person sends after a press moves the matter forward by calling a method on it. Explaining a word, checking its source or adding it to the dictionary is not asked for through the prompt; what the row can say about a word, it says in place.
- **Whether a word is drawn is decided by the program.** The model proposes names, a band (needed or useful) and one line of evidence. The program checks the name against the dictionary, and holds back a word the person just named or passed over earlier in the session.
- **An entry is shown as the person wrote it.** Nothing is translated. `language` decides the row's own text, what a press fills into the prompt, and which starter dictionary is used. Every string the row draws lives in `TEXT` in `hooks/register.tsx`, in each language. The one text in the row the model writes is the line before a name the person has not yet typed on their own: what the method gives for the matter at hand. It is cut to a fixed length, drawn dim, and never filled into the prompt. Opened, the row adds under such a name one sentence on what the method does: the entry's own 方法内核, or for a name with no entry the model's sentence, behind the same `?`.
- **Only what is certain acts on its own.** A word passed over, a word typed unprompted, a failed call: the program acts on these. How strict the judgment is changes only through the person's labels on reviewed turns. Counts of clicks or follows are never fed back to the judge, or it drifts to the words the person already says.
- **Every turn is recorded.** A judgment with no cue and a failed call are both written to the ledger, so a quiet row can be told from a broken one. The row itself says the two apart; the status line is not used for either.
- **A setting with a few known values is set by one press in the row.** Only a value that must be typed (a path) goes through a sentence filled into the prompt.

## The row above the prompt

Every cell of the row is taken from the cues: it never wraps, so added text pushes cues out. What the one row leaves out is reached by `more`, offered only then: one cue a row, its line whole, and what the method does beneath it.

- A marker or status is as short as it can be read: one colored cell for a marker (◆ needed, ◇ useful before the name, + ? after it, ✓ once adopted), in a theme color key so it follows light and dark; a short phrase for a status.
- Before adding or lengthening text in the row, count its cells with `cells()` in `hooks/layout.ts` and check how three typical cues fit at 80 columns.
- A new marker goes through `lead()` or `marker()` in `hooks/layout.ts`, so the width the layout counts is the width drawn.

## The dictionary layout

`hooks/dictionary.ts` and `stats/usage.py` both read it, each entry on its own, in its Chinese and English forms. A label or separator added to one goes into the other, with a test on each side.

## Two hosts, one folder

Codex loads `hooks/hooks.json` from a plugin by default and rejects the `modules` key Claude Code reads there. `.codex-plugin/plugin.json` therefore declares an empty `hooks` of its own; keep it.

## Releasing

Every change in behavior bumps the version in both `.claude-plugin/plugin.json` and `.codex-plugin/plugin.json`: a plugin update pulls new code only when the version changes. Run the checks in the README's Development section first, the end-to-end run included when the change touches the row or the judgment.
