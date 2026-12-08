"""Self-check: python3 stats/test_usage.py"""
import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path

import usage

TERMS = usage.load_terms(
    "## 重新推导：第一性原理（First Principles）\n"
    "- **原词与出处**：英语\n- **别名**：元推导（习惯说法）、从头推。\n"
    "## 候选：检查取舍，模糊痕迹理论（Fuzzy-Trace Theory）\n"
    "## 判断质量参考：ICD 203《分析标准》\n"
    "## 新词收录模板\n"
)


def claude_line(text, **extra):
    record = {"type": "user", "sessionId": "s1", "timestamp": "2026-11-01T00:00:00Z",
              "promptSource": "typed", "message": {"content": text}}
    return json.dumps({**record, **extra}, ensure_ascii=False) + "\n"


class UsageTest(unittest.TestCase):
    def setUp(self):
        self.home = Path(tempfile.mkdtemp())
        self.project = self.home / ".claude/projects/p"
        (self.project / "s1/subagents").mkdir(parents=True)
        (self.home / ".codex").mkdir()

    def test_terms_come_from_headings(self):
        self.assertEqual(TERMS, {"第一性原理": ["第一性原理", "first principles", "元推导", "从头推"],
                                 "模糊痕迹理论": ["模糊痕迹理论", "fuzzy-trace theory"],
                                 "ICD 203": ["icd 203"]})

    def test_english_entries_and_word_edges(self):
        terms = usage.load_terms(
            "## Narrow the search: Minimal Reproducible Example (MRE)\n- **Aliases**: repro case, minimal repro.\n"
            "## 从遏制到预防：8D 问题解决法（Eight Disciplines）\n- **别名**：8D（简称）。\n"
            "## Entry template\n")
        self.assertEqual(terms, {"Minimal Reproducible Example": ["minimal reproducible example", "mre", "repro case",
                                                                  "minimal repro"],
                                 "8D 问题解决法": ["8d 问题解决法", "eight disciplines", "8d"]})
        self.assertEqual(usage.find_words("Write an MRE for this", terms), ["Minimal Reproducible Example"])
        self.assertEqual(usage.find_words("the premreq and commit a8d3", terms), [])  # inside other words
        self.assertEqual(usage.find_words("用8D处理", terms), ["8D 问题解决法"])  # Chinese beside it is an edge
        text = "## Find failure early: Premortem\n- **Call**: List what could go wrong.\n"
        self.assertEqual(usage.unnamed_calls(text), [("Find failure early: Premortem", "List what could go wrong.")])
        self.assertEqual(usage.unnamed_calls(text.replace("List what", "Run a premortem on what")), [])

    def test_both_starters_name_their_words(self):
        folder = Path(usage.__file__).resolve().parent.parent / "dictionary"
        english, chinese = (folder / "starter.en.md").read_text(), (folder / "starter.md").read_text()
        # Compiled apart, so the lists differ; each must hold entries whose call names its own word.
        for text in (english, chinese):
            self.assertGreater(len(usage.load_terms(text)), 15)
            self.assertEqual(usage.unnamed_calls(text), [])

    def test_starter_follows_the_language(self):
        config = self.home / ".config/cantrip"
        config.mkdir(parents=True)
        self.assertEqual(usage.starter(self.home, {}).name, "starter.en.md")
        self.assertEqual(usage.starter(self.home, {"LANG": "zh_CN.UTF-8"}).name, "starter.md")
        self.assertEqual(usage.starter(self.home, {"LC_ALL": "en_US.UTF-8", "LANG": "zh_CN.UTF-8"}).name, "starter.en.md")
        (config / "config.json").write_text(json.dumps({"language": "zh-Hans"}))
        self.assertEqual(usage.starter(self.home, {"LANG": "en_US.UTF-8"}).name, "starter.md")
        self.assertEqual(usage.starter(self.home, {"CANTRIP_LANGUAGE": "en"}).name, "starter.en.md")

    def test_origins_exclusions_and_increment(self):
        main = self.project / "s1.jsonl"
        main.write_text(
            claude_line("用第一性原理看这个方案")
            + claude_line("First Principles again", promptSource="sdk")
            + claude_line("第一性原理", promptSource="system")
            + claude_line("第一性原理是否值得作为AI魔法词")
            + claude_line("<command-name>/x</command-name> 第一性原理")
            + claude_line("第一性原理" + "长" * usage.MAX_PROMPT_CHARS)
            + claude_line("第一性原理", toolUseResult={})
        )
        (self.project / "s1/subagents/agent-a.jsonl").write_text(claude_line("参照 ICD 203 审查"))
        (self.home / ".codex/history.jsonl").write_text(
            json.dumps({"session_id": "c1", "ts": 1794000000, "text": "用模糊痕迹理论检查"}) + "\n")
        state = {}
        hits, _ = usage.scan(self.home, TERMS, state, env={})
        self.assertEqual(sorted((h["product"], h["origin"], h["word"]) for h in hits),
                         [("claude", "ai", "ICD 203"), ("claude", "auto", "第一性原理"),
                          ("claude", "user", "第一性原理"), ("codex", "user", "模糊痕迹理论")])
        self.assertEqual(usage.scan(self.home, TERMS, state, env={})[0], [])  # nothing new
        with main.open("a") as handle:
            handle.write(claude_line("再用第一性原理", timestamp="2026-11-02T00:00:00Z") + '{"type": "user", "half')
        again, _ = usage.scan(self.home, TERMS, state, env={})
        self.assertEqual(len(again), 1)  # only the appended complete line

        table, stale = usage.summarize(hits + again, TERMS, dt.datetime(2026, 11, 11, tzinfo=dt.timezone.utc))
        self.assertEqual(len(table["第一性原理"]["user"]), 1)  # same session counts once
        self.assertEqual(len(table["第一性原理"]["calls"]), 2)
        doubled, _ = usage.summarize(hits * 2, TERMS, dt.datetime(2026, 11, 11, tzinfo=dt.timezone.utc))
        self.assertEqual(len(doubled["第一性原理"]["calls"]), 1)  # duplicated records collapse
        self.assertEqual(stale, ["ICD 203"])  # delegated calls do not count as user use

    def test_a_prompt_cantrip_filled_in_is_not_spontaneous(self):
        (self.project / "s1.jsonl").write_text(
            claude_line("用第一性原理审视", timestamp="2026-11-01T00:10:00Z")  # 10 min after adopting
            + claude_line("再用第一性原理", timestamp="2026-11-01T02:00:00Z")  # past the window
            + claude_line("用第一性原理", sessionId="s2", timestamp="2026-11-01T00:10:00Z"))  # another session
        ledger = self.home / ".config/cantrip/ledger.jsonl"
        ledger.parent.mkdir(parents=True)
        ledger.write_text('{"at":"2026-11-01T00:00:00.000Z","session":"s1","event":"adopted","word":"第一性原理"}\n'
                          '{"at":"2026-11-01T00:00:00.000Z","session":"s1","event":"cued","words":[]}\n{"torn')
        hits, _ = usage.scan(self.home, TERMS, {}, env={})
        self.assertEqual([(h["session"], h["origin"]) for h in hits], [("s1", "cue"), ("s1", "user"), ("s2", "user")])
        table, _ = usage.summarize(hits, TERMS, dt.datetime(2026, 11, 11, tzinfo=dt.timezone.utc))
        self.assertEqual(len(table["第一性原理"]["calls"]), 2)  # the adopted prompt is not a user call
        self.assertEqual(len(table["第一性原理"]["cue"]), 1)

    def test_ledger_path_follows_cantrip(self):
        config = self.home / ".config/cantrip"
        self.assertEqual(usage.ledger_path(self.home, {}), config / "ledger.jsonl")
        config.mkdir(parents=True)
        (config / "config.json").write_text('{"ledger": "/x/l.jsonl"}')
        self.assertEqual(usage.ledger_path(self.home, {}), Path("/x/l.jsonl"))
        self.assertEqual(usage.ledger_path(self.home, {"CANTRIP_LEDGER": "/y.jsonl"}), Path("/y.jsonl"))
        self.assertEqual(usage.ledger_path(self.home, {"XDG_CONFIG_HOME": "/xdg"}), Path("/xdg/cantrip/ledger.jsonl"))

    def test_check_finds_calls_that_do_not_name_their_word(self):
        text = ("## 比较取舍：帕累托最优（Pareto Optimality）\n- **一句调用**：用帕累托分析比较这些方案。\n"
                "## 跨角色处置：8D 问题解决法（Eight Disciplines）\n- **别名**：8D。\n- **一句调用**：用 8D 处理。\n"
                "## 新词收录模板\n- **一句调用**：方法名＋任务。\n")
        self.assertEqual(usage.unnamed_calls(text),
                         [("比较取舍：帕累托最优（Pareto Optimality）", "用帕累托分析比较这些方案。")])

    def test_report_scans_first(self):
        config = self.home / ".config/cantrip"
        config.mkdir(parents=True)
        dictionary = self.home / "words.md"
        dictionary.write_text("## 重新推导：第一性原理（First Principles）\n")
        (config / "config.json").write_text(json.dumps({"dictionary": str(dictionary)}))
        (self.project / "s1.jsonl").write_text(claude_line("用第一性原理看"))
        self.assertEqual(usage.main(["report", "--home", str(self.home)], env={}), 0)
        self.assertEqual(len(usage.read_hits(config / "usage/data")), 1)
        self.assertEqual(usage.main(["report", "--home", str(self.home)], env={}), 0)
        self.assertEqual(len(usage.read_hits(config / "usage/data")), 1)  # offsets kept: no double count

    def test_a_renamed_entry_keeps_its_history(self):
        terms = usage.load_terms("## 分析整体关联：系统思考（Systems Thinking）\n\n- **别名**：系统思维。\n")
        name_of = usage.current(terms)
        data = self.home / "data"
        data.mkdir()
        (data / "m.jsonl").write_text(json.dumps(
            {"ts": "2026-01-01T00:05:00Z", "session": "s1", "origin": "user", "word": "系统思维"}) + "\n")
        hits = usage.read_hits(data, name_of)
        self.assertEqual(hits[0]["word"], "系统思考")
        ledger = self.home / "ledger.jsonl"
        ledger.write_text(json.dumps({"at": "2026-01-01T00:00:00Z", "session": "s1", "event": "cued",
                                      "words": [{"name": "系统思维", "score": 80}]}))
        self.assertEqual(usage.followed(ledger, hits, name_of), {"系统思考": [1, 1]})

    def test_ledger_reads_each_sessions_file_and_judged_rows(self):
        ledger = self.home / "ledger.jsonl"
        ledger.write_text(json.dumps({"at": "2026-01-01T00:00:00Z", "session": "s1", "event": "cued",
                                      "words": [{"name": "事前验尸", "score": 80}]}) + "\n")
        (self.home / "ledger").mkdir()
        (self.home / "ledger/s2.jsonl").write_text("\n".join(json.dumps(row) for row in [
            {"at": "2026-01-02T00:00:00Z", "session": "s2", "event": "judged",
             "words": [{"name": "事前验尸", "level": "useful", "here": "x"}], "held": {}},
            {"at": "2026-01-02T00:10:00Z", "session": "s2", "event": "judged", "words": [], "held": {}},
            {"at": "2026-01-02T00:20:00Z", "session": "s2", "event": "failed", "reason": "api-error"}]))
        hits = [{"ts": "2026-01-02T00:05:00Z", "session": "s2", "origin": "user", "word": "事前验尸"}]
        self.assertEqual(usage.followed(ledger, hits), {"事前验尸": [2, 1]})
        self.assertEqual(len(usage.ledger_rows(ledger, "failed")), 1)

    def test_followed_counts_the_next_prompt_only(self):
        ledger = self.home / "ledger.jsonl"
        cue = lambda at, *names: json.dumps({"at": at, "session": "s1", "event": "cued",
                                             "words": [{"name": n, "score": 80} for n in names]})
        ledger.write_text("\n".join([cue("2026-01-01T00:00:00Z", "第一性原理", "事前验尸"),
                                     cue("2026-01-01T00:10:00Z", "第一性原理"),
                                     cue("2026-01-01T05:00:00Z", "事前验尸"), "torn"]))
        hit = lambda ts, word, session="s1": {"ts": ts, "session": session, "origin": "user", "word": word}
        hits = [hit("2026-01-01T00:05:00Z", "第一性原理"),        # after the first cue, before the second
                hit("2026-01-01T00:20:00Z", "事前验尸"),          # after a later cue took the row: not followed
                hit("2026-01-01T07:00:00Z", "事前验尸"),          # past the window
                hit("2026-01-01T00:11:00Z", "第一性原理", "s2")]  # another session
        self.assertEqual(usage.followed(ledger, hits), {"第一性原理": [2, 1], "事前验尸": [2, 0]})
        self.assertEqual(usage.followed(self.home / "none.jsonl", hits), {})

    def test_store_and_dictionary_default_to_cantrip_config(self):
        config = self.home / ".config/cantrip"
        config.mkdir(parents=True)
        dictionary = self.home / "words.md"
        dictionary.write_text("## 重新推导：第一性原理（First Principles）\n- **一句调用**：用第一性原理审视。\n")
        (config / "config.json").write_text(json.dumps({"dictionary": str(dictionary)}))
        (self.project / "s1.jsonl").write_text(claude_line("用第一性原理看"))
        self.assertEqual(usage.main(["scan", "--home", str(self.home)], env={}), 0)
        self.assertTrue((config / "usage/state.json").is_file())
        self.assertEqual(len(usage.read_hits(config / "usage/data")), 1)
        self.assertEqual(usage.main(["check", "--home", str(self.home)], env={}), 0)
        (config / "config.json").write_text("{}")
        self.assertEqual(usage.main(["check", "--home", str(self.home)], env={}), 0)  # none set: the starter one
        (config / "config.json").write_text(json.dumps({"dictionary": str(self.home / "gone.md")}))
        self.assertEqual(usage.main(["report", "--home", str(self.home)], env={}), 2)  # unreadable: fail, not zero

    def test_unknown_format_fails_loudly(self):
        (self.project / "s1.jsonl").write_text('{"kind": "renamed"}\n')
        with self.assertRaises(usage.FormatError):
            usage.scan(self.home, TERMS, {}, env={})
        (self.project / "s1.jsonl").unlink()
        (self.home / ".codex/history.jsonl").write_text('{"id": 1}\n')
        with self.assertRaises(usage.FormatError):
            usage.scan(self.home, TERMS, {}, env={})


if __name__ == "__main__":
    unittest.main()
