"""Evidence for a cold-start skill load, independently of answer quality."""

import unittest
import contextlib
import io
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from trigger import CASES, claude, classify, fixture, main, trace


def command(output, exit_code=0):
    return {'type': 'item.completed', 'item': {'type': 'command_execution',
            'command': 'cat .agents/skills/magic-words/SKILL.md',
            'aggregated_output': output, 'exit_code': exit_code}}


def codex(*events):
    return [{'type': 'thread.started'}, {'type': 'turn.started'}, *events, {'type': 'turn.completed'}]


class TriggerTest(unittest.TestCase):
    def test_shipped_skill_matches_the_reviewed_protocol(self):
        root = Path(__file__).resolve().parents[1]
        spec = (root / "SPEC.md").read_text(encoding="utf-8")
        expected = spec.split("```yaml\n", 1)[1].split("```", 1)[0]
        skill = (root / "skills/magic-words/SKILL.md").read_text(encoding="utf-8")
        self.assertTrue(skill.startswith("---\n" + expected + "---\n"))

    def test_no_success_exit_for_an_unobservable_skip(self):
        checkout = str(Path(__file__).resolve().parents[1])
        with patch('trigger.probe', return_value=('absent', {})), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(1, main(['claude', checkout, '--case', 'T5']))
        with patch('trigger.probe', side_effect=[('skill', {}), ('absent', {})]), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(0, main(['claude', checkout, '--case', 'T6', 'T5']))

    def test_same_cases_and_no_extra_task_in_claude_prompt(self):
        self.assertEqual(CASES['zh'].keys(), CASES['en'].keys())
        for language in CASES:
            prompt = CASES[language]['T5']
            command = claude(Path('/work'), {'XDG_CONFIG_HOME': '/work/settings'}, prompt, language)
            self.assertEqual(command[-1], prompt)
            boundary = command[command.index('--append-system-prompt') + 1]
            self.assertIn('/work/settings', boundary)
            self.assertNotIn('magic-words', boundary)

    def test_skill_can_find_packaged_tools_but_not_personal_files(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            for host in ('codex', 'claude'):
                project = root / host
                plugin, book, _ = fixture(host, Path(__file__).resolve().parents[1], project)
                self.assertTrue((plugin / 'skills/magic-words/SKILL.md').is_file())
                self.assertTrue((plugin / 'stats/usage.py').is_file())
                self.assertTrue((plugin / 'dictionary/starter.md').is_file())
                self.assertFalse(book.is_relative_to(plugin))
                self.assertFalse((plugin / 'hooks').exists())

    def test_read_requires_success_and_content(self):
        self.assertEqual('read', trace(codex(command('name: magic-words\n# AI magic words'))))
        self.assertEqual('failed', trace(codex(command('permission denied', 1))))
        self.assertEqual('unknown', trace(codex(command(''))))
        self.assertEqual('unknown', trace(codex(command('name: magic-words'))))

    def test_late_load_does_not_pass(self):
        early = command('dictionary')
        before = {**early, 'item': {**early['item'], 'command': 'cat .config/cantrip/words.md'}}
        body = command('name: magic-words\n# AI magic words')
        self.assertEqual('late', trace(codex(before, body)))
        self.assertEqual('late', classify('T6', 'late', True))
        self.assertEqual('false-positive', classify('T5', 'late', True))

    def test_rejected_read_does_not_prove_a_skip(self):
        error = {'type': 'tool_result', 'tool_use_id': 'r', 'is_error': True}
        events = [{'type': 'system', 'subtype': 'init'},
                  {'type': 'user', 'message': {'content': [error]}},
                  {'type': 'result', 'subtype': 'success'}]
        self.assertEqual('failed', trace(events))

    def test_later_search_in_skill_does_not_erase_body_read(self):
        body = command('name: magic-words\n# AI magic words')
        self.assertEqual('read', trace(codex(body, command('matching line'))))

    def test_claude_requires_matching_skill_result(self):
        load = {'type': 'tool_use', 'name': 'Skill', 'id': 'a', 'input': {'skill': 'cantrip:magic-words'}}
        result = {'type': 'tool_result', 'tool_use_id': 'a', 'content': 'Launching skill'}
        def events(reply):
            return [{'type': 'system', 'subtype': 'init'},
                    {'type': 'assistant', 'message': {'content': [load]}},
                    {'type': 'user', 'message': {'content': [reply]}},
                    {'type': 'result', 'subtype': 'success'}]
        self.assertEqual('skill', trace(events(result)))
        self.assertEqual('unknown', trace(events({**result, 'tool_use_id': 'b'})))
        self.assertEqual('failed', trace(events({**result, 'is_error': True})))

    def test_an_answer_is_not_a_load_and_missing_traces_are_unknown(self):
        answer = {'type': 'item.completed', 'item': {'type': 'agent_message', 'text': 'name: magic-words'}}
        self.assertEqual('absent', trace(codex(answer)))
        self.assertEqual('unknown', trace([answer]))
        self.assertEqual('unknown', classify('T5', 'absent', False))
        self.assertEqual('miss', classify('T1', 'absent', True))
        self.assertEqual('false-positive', classify('T5', 'skill', True))
        self.assertEqual('failed', classify('T1', 'failed', True))


if __name__ == '__main__':
    unittest.main()
