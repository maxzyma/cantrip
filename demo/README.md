# Checking personal dictionary changes

Run the [local checks](../README.md#development) first. They use temporary dictionaries and intercepted file operations. Compare the [protocol](../SPEC.md#protocol) with the [skill](../skills/magic-words/SKILL.md) before starting a live run.

## Cold starts

[trigger.py](trigger.py) runs synthetic requests against isolated copies on macOS. It uses your existing host login and spends model turns. Use the same inputs, model and limits on the previous checkout and the candidate. Capture the JSON lines outside the repository.

```sh
python3 -B demo/trigger.py claude . --language zh
python3 -B demo/trigger.py codex . --model <available-model> --language zh
```

Repeat with `--language en`. Each request starts fresh. T6 checks that the host exposes a successful skill load. T1 asks for methods in a passage. T5 asks for a premortem directly. Check the order of skill and dictionary access. Count a skip only after a positive control. Keep failures, unknowns and unrun cases separate. The probe reports routing only. Judge the answer and file changes separately.

Claude Code uses a plugin copy with only Skill and Read available. The system prompt supplies the isolated configuration directory because Read cannot discover environment variables. Codex uses the checkout's skill as a project skill with read access limited to the fixture. Neither setup exercises marketplace installation.

## Candidate observations

Local 0.8.0 candidate on base `66a241f`, 2026-12-19 00:02 UTC+8. The skill file's SHA-256 begins with `fc16eeedba74`. The 0.7.6 file (`7e6a97654ada`) failed a strict YAML parse at an unquoted colon in the description. The candidate fields parse and match the [specified name and description](../SPEC.md#skill).

The English cold starts used the three requests above once per host. All six yielded observable traces. Both hosts loaded the skill before dictionary access for T6 and T1. Neither loaded it or accessed the dictionary for T5.

| Host and model | Missed loads | Unwanted loads | Failed / unknown / unrun |
| --- | --- | --- | --- |
| Claude Code, claude-opus-5-5 | 0/2 | 0/1 | 0 / 0 / 0 |
| Codex CLI 0.174.0, gpt-6.3-astra | 0/2 | 0/1 | 0 / 0 / 0 |

In an earlier Chinese probe the restricted Claude session read the starter file for T6 and a directory read failed in T5. Keep the configuration path and read limitations in the host context for both versions. These samples cannot establish a change in reliability.

### Chinese conversation and file checks

In a fresh Claude Code 2.1.351 session with the local plugin, start with one synthetic entry `验收测试`. Use the Chinese starter as the only source for imports. Compare the entire file before and after each reply. The following outcomes were observed in order.

| Input | Reply and file result |
| --- | --- |
| Ask whether the starter and personal file contain 事前验尸 and request a preview | The skill loaded, showed the starter entry and disclosed that the original source had not been reopened. No edit. |
| 加 | Added 事前验尸 once. The section matched the starter and the original entry was unchanged. |
| Preview 第一性原理 and 发散思维 in that order, then say 加 | Asked which to add. The file still had two entries. |
| 只加第二个 | Appended only 发散思维. Both earlier entries were byte-for-byte unchanged. |
| Preview 第一性原理, then 先不加, then 加 | Asked for an explicit name. No edit. |
| Preview 苏格拉底式提问, then edit 周五上线，周一回访. Answer 加 to 加个小标题吗？ | Added the heading 上线与回访安排 to the article. The dictionary still had the same three entries. |

In Codex, start with only 事前验尸（Premortem）. Ask to add the alias `pre-mortem`. The agent read the skill and invoked the editor. Readback showed one new alias and the original call.

Two Chinese [row runs](drive.py) completed with the [ledger checks](check.py). In the first, pressing 横展 filled the name and showed the example. In the second, a personal file containing only 验收测试 received the displayed 横展 section from `+` intact. Both sends included the user's own words. The last turns stayed quiet. Stale offers and failed writes were tested with [intercepted file operations](../hooks/adoption.test.ts).

### Remaining acceptance work

The [full matrix](../SPEC.md#acceptance) still needs both hosts and languages, including image inputs, public-source checks with private distractors, ambiguous meanings, recovery from interrupted writes and the remaining multi-turn selections. Check each actual answer and diff. A test of the editor alone cannot show which operation a host will choose. No comparison of method effectiveness was run.
