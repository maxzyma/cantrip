---
name: magic-words
description: Background and rules for AI magic words (方法名, method names used to call a method in a prompt) and the person's magic-word dictionary. Use when looking up, explaining, adding or revising a magic word or a dictionary entry.
---

# AI magic words

A magic word (魔法词) is the established name of a method, used in a prompt in place of explaining the method each time: "用第一性原理审视这个方案" instead of a paragraph of steps. The call is the name plus the task; context the conversation already has is not restated. "Magic word" is a memorable collective name, not an academic theory.

The person keeps their own dictionary: a Markdown file, one `## ` section per word, whose absolute path is the cantrip plugin's `dictionary` option (`/config` row `cantrip.dictionary`; stored under `pluginConfigs.cantrip.options` in Claude Code settings). If it is not set, ask for it. The dictionary is the only place entries are kept.

## An entry

The heading reads `卡点：中文名（Original）`: the sticking point the method helps with, then its Chinese name, then the original term. The body carries:

- **中文名称、母语原词与语种**: the name, the term in the language it originated in, that language, and whether it is a theory, method or practice principle. Habitual alternative names go on a line `**别名**：甲、乙`.
- **方法内核**: what action it helps complete.
- **一句调用**: the name plus a task. It is what cantrip fills into the prompt when the word is adopted, so it should read as a sentence the person would send.
- **执行标志** and **常见误用**: how to tell the method actually carried out from the term merely performed.
- **来源与效果**: the checked source, models and cases where it was tried; with no evidence, say the effect is unverified.

## Rules for the original term and its source

- Every entry, new or old, gives the Chinese name, the native original term, its language and a locatable source. The native term is in the language the term came from, not inferred from the author's nationality. A non-English term keeps its original language, with the common English name listed separately; a term coined in Chinese stays Chinese, with no invented English.
- Check the term and its meaning in the original text. A common English rendering, your own translation or a similar idea is not the original term. Keep apart the source of the term, earlier precedents of the idea, and evidence of who coined it; when the coiner is not established, do not assign one.
- When explaining a word in conversation, give the verified original term, its language and a locatable source, and unpack the meaning from the original term. Distinguish historical wording, the modern name and the common translation. Say plainly when the source or the reading of the term is unverified; never invent an etymology. When the person simply uses a word to call a task, do not explain it again.
- Verifying the source and meaning of a term is separate from evidence that calling it works with an AI. Without an experiment, do not claim the call is effective.
- When the standard for entries changes, apply it to every existing entry, not only the template or new ones; list each gap that cannot be checked.
