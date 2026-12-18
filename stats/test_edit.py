import fcntl
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import edit
import usage


def entry(name, other="", call=None):
    return (f"## Try: {name}{other}\n\n- **Term and source**: English, Example §1.\n"
            f"- **Core**: Try the method.\n- **Call**: {call or 'Use ' + name + ' here.'}\n"
            "- **Signs**: The result changes.\n- **Misuse**: Only naming it.\n"
            "- **Evidence and effect**: Untested.\n\n")


class Editing(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        self.env = {"XDG_CONFIG_HOME": folder.name, "CANTRIP_LANGUAGE": "en"}
        self.config = self.home / "cantrip" / "config.json"
        self.copy = self.config.with_name("magic-words.md")
        self.a = self.home / "a.md"
        self.b = self.home / "b.md"
        self.a.write_text("# Mine\n\n" + entry("Alpha"))
        self.b.write_text(entry("Beta"))

    def inspect(self):
        return edit.inspect(self.home, self.env)

    def apply(self, op, at=None, **kwargs):
        snapshot = {} if op == "switch" else at or self.inspect()
        keys = {k: snapshot[k] for k in ("dictionary", "revision") if k in snapshot}
        return edit.apply(self.home, self.env, dict(keys, op=op, **kwargs))

    def select(self, path):
        return self.apply("switch", path=str(path))

    def test_preview_then_first_write(self):
        before = self.inspect()
        starter = Path(before["dictionary"])
        original = starter.read_bytes()
        self.assertFalse(self.config.parent.exists())
        self.apply("add", at=before, name="Alpha", section=entry("Alpha"))
        settings = json.loads(self.config.read_text())
        self.assertEqual(settings["starterSeen"], list(usage.load_terms(original.decode())))
        self.assertEqual(starter.read_bytes(), original)
        self.assertEqual(self.inspect()["dictionary"], str(self.copy))
        self.assertEqual(self.copy.read_bytes(), original + b"\n" + entry("Alpha").rstrip().encode() + b"\n")
        self.assertFalse(self.apply("add", name="Alpha", section=entry("Alpha"))["changed"])

    def test_switch_seen_is_scoped_and_environment_wins(self):
        self.config.parent.mkdir()
        self.config.write_text(json.dumps(dict(dictionary=str(self.a), starterSeen=["Divergent Thinking"], custom=12)))
        self.assertIn(["Divergent Thinking"], [group[:1] for group in self.inspect()["removed"]])
        self.env["CANTRIP_DICTIONARY"] = str(self.a)
        result = self.select(self.b)
        self.assertEqual(result["dictionary"], str(self.a))
        self.assertEqual(result["saved"], str(self.b))
        self.assertEqual(json.loads(self.config.read_text())["custom"], 12)
        del self.env["CANTRIP_DICTIONARY"]
        self.assertFalse(self.inspect()["removed"])
        self.select(self.a)
        self.assertIn(["Divergent Thinking"], [group[:1] for group in self.inspect()["removed"]])

    def test_stale_preview_never_replaces_a_changed_file_or_follows_a_switch(self):
        self.select(self.a)
        before = self.inspect()
        self.a.write_text(self.a.read_text() + entry("Second") + "new note\n")
        with self.assertRaisesRegex(ValueError, "changed"):
            self.apply("add", at=before, name="Second", section=entry("Second"))
        self.assertFalse(self.apply("add", name="Second", section=entry("Second"))["changed"])
        self.select(self.b)
        with self.assertRaisesRegex(ValueError, "changed"):
            self.apply("delete", at=before, name="Alpha")
        self.assertTrue(self.a.read_text().endswith("new note\n"))
        self.assertEqual(self.b.read_text(), entry("Beta"))

    def test_no_unknown_copy_or_bad_settings_overwritten(self):
        self.config.parent.mkdir()
        self.copy.write_text("mine")
        with self.assertRaises(FileExistsError):
            self.apply("add", name="Alpha", section=entry("Alpha"))
        self.assertEqual(self.copy.read_text(), "mine")
        self.assertFalse(self.config.exists())
        for bad in ("{", "[]", '{"starterSeen":"Alpha"}'):
            self.config.write_text(bad)
            with self.assertRaises(ValueError):
                self.select(self.a)
            self.assertEqual(self.config.read_text(), bad)

    def test_only_finish_config_for_unchanged_copy(self):
        before = self.inspect()
        request = dict(at=before, name="Alpha", section=entry("Alpha"))
        with patch.object(edit, "save_config", side_effect=OSError("disk full")):
            with self.assertRaisesRegex(edit.PendingCopy, "disk full") as error:
                self.apply("add", **request)
        stamp = self.copy.stat().st_mtime_ns
        self.assertFalse(self.config.exists())
        self.apply("add", **request, resume=error.exception.resume)
        self.assertEqual(self.inspect()["dictionary"], str(self.copy))
        self.assertEqual(self.copy.stat().st_mtime_ns, stamp)

    def test_aliases_leave_legacy_core_and_notes_untouched(self):
        old = "## 卡点：原名（Original）\r\n- **适用卡点与方法内核**：旧文。\r\n- **一句调用**：用原名做事。\r\n"
        self.a.write_bytes(old.encode())
        self.select(self.a)
        self.apply("alias", name="原名", alias="别称")
        self.assertFalse(self.apply("alias", name="原名", alias="别称")["changed"])
        self.assertIn("别称", self.a.read_text())
        with self.assertRaises(ValueError):
            self.apply("delete", name="别称")
        self.apply("unalias", name="原名", alias="别称")
        self.assertEqual(self.a.read_bytes(), old.encode())

    def test_merge_keeps_target_call_and_both_notes(self):
        self.a.write_text(entry("Alpha", " (Old)") + "- **Aliases**: A1, A2\nprivate note\n" +
                          entry("Beta") + "another note\n")
        self.select(self.a)
        self.apply("merge", name="Alpha", into="Beta")
        text = self.a.read_text()
        self.assertEqual(usage.load_terms(text), {"Beta": ["beta", "alpha", "old", "a1", "a2"]})
        for phrase in ("private note", "another note", "Use Beta here."):
            self.assertIn(phrase, text)
        self.assertNotIn("Use Alpha here.", text)
        self.assertFalse(self.inspect()["removed"])
        self.assertFalse(self.apply("add", name="Alpha", section=entry("Alpha"))["changed"])
        self.apply("unalias", name="Beta", alias="Alpha")
        self.assertEqual(usage.load_terms(self.a.read_text()), {"Beta": ["beta", "old", "a1", "a2"]})

    def test_remove_last_then_reselect_and_restore(self):
        self.a.write_text("# Mine\n" + entry("Alpha", " (Old)") + "- **Aliases**: A1\nprivate note\n")
        self.select(self.a)
        self.apply("delete", name="Alpha")
        self.assertEqual(usage.load_terms(self.a.read_text()), {})
        self.assertEqual(self.inspect()["removed"], [["Alpha", "Old", "A1"]])
        self.assertNotIn("private note", self.a.read_text())
        self.select(self.b)
        self.select(self.a)
        with self.assertRaisesRegex(ValueError, "restore"):
            self.apply("add", name="A1", section=entry("A1"))
        self.apply("restore", name="Alpha", section=entry("Alpha"))
        self.assertEqual(usage.load_terms(self.a.read_text()), {"Alpha": ["alpha"]})
        self.assertFalse(self.inspect()["removed"])
        self.assertFalse(self.a.read_text().startswith("<!--"))

    def test_revise_only_selected_field_and_protect_primary_call(self):
        self.select(self.a)
        before = self.a.read_text()
        for bad in ("- **Call**: Try this.", "- **Call**: Alpha", "## Oops\n"):
            with self.assertRaises(ValueError):
                self.apply("revise", name="Alpha", old="- **Call**: Use Alpha here.", new=bad)
        self.assertEqual(self.a.read_text(), before)
        self.apply("revise", name="Alpha", old="- **Core**: Try the method.", new="- **Core**: Try twice.")
        self.assertEqual(self.a.read_text(), before.replace("Try the method.", "Try twice."))

    def test_reject_partial_or_ambiguous_additions(self):
        self.select(self.a)
        before = self.a.read_text()
        for section in (entry("Beta", " (B)", "Use B here."), entry("Zed"), entry("Beta")+entry("Gamma"),
                        "## Beta\n- **Call**: Use Beta here.\n", entry("Beta").replace("**Call**","**Other**")):
            with self.assertRaises(ValueError):
                self.apply("add", name="Beta", section=section)
        self.assertEqual(self.a.read_text(), before)

    def test_switch_and_add_requires_the_requested_dictionary_to_be_active(self):
        self.env["CANTRIP_DICTIONARY"] = str(self.a)
        self.assertFalse(self.select(self.b)["active"])
        with self.assertRaisesRegex(ValueError, "changed"):
            self.apply("add", at={**self.inspect(), "dictionary": str(self.b)}, name="Gamma", section=entry("Gamma"))
        self.assertEqual(self.b.read_text(), entry("Beta"))
        del self.env["CANTRIP_DICTIONARY"]
        self.apply("add", name="Gamma", section=entry("Gamma"))
        self.assertEqual(list(usage.load_terms(self.b.read_text())), ["Beta", "Gamma"])
        self.assertEqual(self.a.read_text(), "# Mine\n\n" + entry("Alpha"))

    def test_changed_copy_cannot_be_resumed(self):
        change = dict(name="Alpha", section=entry("Alpha"))
        with patch.object(edit, "save_config", side_effect=OSError("disk full")):
            with self.assertRaises(edit.PendingCopy) as error:
                self.apply("add", **change)
        self.copy.write_text("different")
        with self.assertRaises(ValueError):
            self.apply("add", **change, resume=error.exception.resume)
        self.assertEqual(self.copy.read_text(), "different")
        self.assertFalse(self.config.exists())

    def test_legacy_starter_deletion_blocks_aliases(self):
        self.config.parent.mkdir()
        self.config.write_text(json.dumps(dict(dictionary=str(self.a), starterSeen=["Premortem"])))
        for name in ("Premortem", "pre-mortem"):
            with self.assertRaisesRegex(ValueError, "restore"):
                self.apply("add", name=name, **({} if name == "Premortem" else {"section": entry(name)}))
        self.apply("restore", name="Premortem")
        self.assertFalse(self.inspect()["removed"])

    def test_lock_covers_the_dictionary_until_replacement(self):
        self.select(self.a)
        replace = os.replace

        def concurrent_attempt(source, target):
            with Path(target).open("rb") as other:
                with self.assertRaises(BlockingIOError):
                    fcntl.flock(other, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return replace(source, target)

        with patch.object(edit.os, "replace", side_effect=concurrent_attempt):
            self.apply("alias", name="Alpha", alias="First")

    def test_merge_preserves_qualifications_on_aliases(self):
        self.a.write_text(entry("Alpha") + "- **Aliases**: A1 (offline only), A2.\n" + entry("Beta"))
        self.select(self.a)
        self.apply("merge", name="Alpha", into="Beta")
        self.assertIn("A1 (offline only)", self.a.read_text())
        self.assertEqual(usage.load_terms(self.a.read_text()), {"Beta": ["beta", "alpha", "a1", "a2"]})

    def test_never_silently_replace_a_supplied_section(self):
        self.select(self.a)
        with self.assertRaises(ValueError):
            self.apply("add", name="Divergent Thinking", section="## Divergent Thinking\n- **Core**: Unrelated.\n")
        self.assertEqual(self.a.read_text(), "# Mine\n\n" + entry("Alpha"))

    def test_adopt_restore_a_starter_without_translating(self):
        self.select(self.a)
        self.apply("add", name="Divergent Thinking")
        first = self.a.read_text()
        self.assertIn("Guilford", first)
        self.apply("delete", name="Divergent Thinking")
        self.apply("restore", name="Divergent Thinking")
        self.assertEqual(self.a.read_text(), first)


if __name__ == "__main__":
    unittest.main()
