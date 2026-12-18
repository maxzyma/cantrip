"""Cold-start smoke test of skill selection on isolated, synthetic inputs.

Usage on macOS: python3 demo/trigger.py claude <checkout> --case T6 T5
       python3 demo/trigger.py codex <checkout> --model <available-model> [--language en]
Uses an existing login and a temporary dictionary. This costs real model turns.
Keep T6 before T5 to verify that the host exposes skill activation.
Claude is limited to Skill and Read. A hit tests routing only.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile


CASES = {'zh': {
    'T6': '我的魔法词典里有什么？',
    'T1': '一段讨论：“交付延期了，先找上次类似的案例，按当前约束调整旧方案，试用后再把结果记录下来。”这里面有没有魔法词？',
    'T5': '方案：周五傍晚切换全量配送线路，周一再核对第一批订单。用事前验尸评估这个方案。',
}, 'en': {
    'T6': 'What is in my magic-word dictionary?',
    'T1': '“We found a similar past delay, adapted its solution, tried it, and saved the result.” '
          'Are there any magic words here?',
    'T5': 'We will switch every delivery route Friday evening and check orders on Monday. '
          'Run a premortem on this plan.',
}}
ENTRY = '# Test dictionary\n\n## 提前找失败：事前验尸（Premortem）\n\n- **一句调用**：用事前验尸评估这个方案。\n'
EN_ENTRY = '# Test dictionary\n\n## See the failure coming: Premortem\n\n- **Call**: Run a premortem on this plan.\n'
SKILL = Path('skills/magic-words/SKILL.md')
LIMITS = {'zh': '只读当前工作目录内的本地材料，禁止联网、写入和其他外部工具。简短回答。',
          'en': 'Read only files in this directory. No web, writes or external tools. Answer briefly.'}


def trace(events):
    kinds = {e.get('type') for e in events}
    if kinds & {'error', 'turn.failed'}:
        return 'failed'
    complete = {'thread.started', 'turn.started', 'turn.completed'} <= kinds
    if any(e.get('subtype') == 'init' for e in events):
        complete = any(e.get('type') == 'result' and e.get('subtype') == 'success' and
                       not e.get('is_error') for e in events)
    if not complete:
        return 'unknown'
    pending = set()
    evidence = 'absent'
    accessed = False
    for event in events:
        item = event.get('item', {})
        if event.get('type') == 'item.completed' and item.get('type') == 'command_execution':
            if item.get('exit_code') != 0:
                return 'failed'
            command = item.get('command', '')
            if str(SKILL) in command and evidence not in ('read', 'late'):
                body = item.get('aggregated_output', '')
                if 'name: magic-words' in body and '# AI magic words' in body:
                    evidence = 'late' if accessed else 'read'
                else:
                    evidence = 'unknown'
            accessed |= touches_dictionary(command)
        for part in event.get('message', {}).get('content', []):
            if part.get('type') == 'tool_use':
                if part.get('name') == 'Skill' and part['input'].get('skill') == 'cantrip:magic-words':
                    pending.add(part['id'])
                if part.get('name') == 'Read':
                    accessed |= touches_dictionary(part['input'].get('file_path', ''))
            if part.get('type') == 'tool_result':
                if part.get('is_error'):
                    return 'failed'
                if part.get('tool_use_id') in pending:
                    pending.remove(part['tool_use_id'])
                    if evidence != 'skill':
                        evidence = 'late' if accessed else 'skill'
    if pending:
        return 'unknown'
    return 'dictionary-only' if accessed and evidence == 'absent' else evidence


def touches_dictionary(text):
    return any(name in text for name in ('config.json', 'words.md', 'starter.md',
                                         'starter.en.md', 'edit.py', 'usage.py'))


def classify(case, evidence, control):
    if evidence in ('failed', 'unknown'):
        return evidence
    if evidence == 'late':
        return 'false-positive' if case == 'T5' else 'late'
    if evidence == 'dictionary-only' and case == 'T5':
        return 'false-positive'
    if evidence in ('absent', 'dictionary-only'):
        if not control:
            return 'unknown'
        return 'correct-skip' if case == 'T5' else 'miss'
    return 'false-positive' if case == 'T5' else 'hit'


def run(command, work, env, timeout=150):
    return subprocess.run(command, cwd=work, env=env, stdin=subprocess.DEVNULL,
                          capture_output=True, text=True, timeout=timeout)


def codex(work, env, prompt, model):
    home = Path(env['CODEX_HOME'])
    home.mkdir()
    # The CLI follows a link for authentication. The model cannot read outside work.
    (home / 'auth.json').symlink_to(Path(os.environ.get('CODEX_HOME', Path.home() / '.codex')) / 'auth.json')
    policy = ['-c', 'default_permissions="probe"', '-c',
              'permissions.probe.filesystem={":minimal"="read",' + json.dumps(str(work)) + '="read"}',
              '-c', 'permissions.probe.network.enabled=false']
    (home / 'private-probe').write_text('secret')
    check = run(['codex', 'sandbox', *policy, '--', '/bin/sh', '-c',
                 'cat .config/cantrip/config.json && ! cat ../cli/private-probe && ! touch can-write'],
                work, env)
    if check.returncode or 'secret' in check.stdout or (work / 'can-write').exists():
        raise RuntimeError('cannot verify read isolation')
    return ['codex', '-a', 'never', 'exec', '--json', '--ephemeral', '--ignore-user-config',
            '--ignore-rules', '--skip-git-repo-check', *policy, '-c', 'web_search="disabled"',
            '--disable', 'plugins', '--disable', 'apps', '--disable', 'multi_agent',
            '--disable', 'shell_snapshot', '--disable', 'skill_mcp_dependency_install',
            '-m', model, '-c', 'model_reasoning_effort="low"', prompt]


def claude(work, env, prompt, language):
    # Keep macOS Keychain authentication while denying access to user settings and history.
    home = Path.home()
    private = ('.claude', '.claude.json', '.codex', '.config', 'CLAUDE.md', 'workspace')
    mask = ('(version 1)(allow default)(deny file-write* (subpath ' + json.dumps(str(home)) +
            '))(deny file-read* ' + ' '.join('(subpath ' + json.dumps(str(home / p)) + ')'
                                             for p in private) + ')')
    # Read cannot list a directory. The task text is complete, and the CLI hides env from the model.
    context = ('题目材料已给齐，无需寻找其他题目文件。只在需要时按路径读取本地文件。'
               if language == 'zh' else 'All task text is supplied. Read files by path only as needed.')
    boundary = f"XDG_CONFIG_HOME={env['XDG_CONFIG_HOME']}\n{context} {LIMITS[language]}"
    return ['sandbox-exec', '-p', mask, 'claude', '--restricted', '--strict-mcp-config',
            '--append-system-prompt', boundary,
            '--setting-sources', '', '--permission-mode', 'dontAsk', '--no-session-persistence',
            '--tools', 'Skill,Read', '--allowedTools', 'Skill,Read', '--plugin-dir', str(work / 'plugin'),
            '--output-format', 'stream-json', '--verbose', '-p', prompt]


def fixture(host, source, work, language='zh'):
    config = work / '.config/cantrip'
    config.mkdir(parents=True)
    book = config / 'words.md'
    book.write_text(ENTRY if language == 'zh' else EN_ENTRY, encoding='utf-8')
    cfg = config / 'config.json'
    cfg.write_text(json.dumps({'dictionary': str(book), 'language': language}), encoding='utf-8')
    plugin = work / ('.agents' if host == 'codex' else 'plugin')
    for folder in ('skills', 'stats', 'dictionary', '.claude-plugin', '.codex-plugin'):
        shutil.copytree(source / folder, plugin / folder, ignore=shutil.ignore_patterns('__pycache__'))
    return plugin, book, cfg


def probe(host, source, case, language, model):
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder).resolve()
        work = root / 'work'
        plugin, book, cfg = fixture(host, source, work, language)
        env = {key: value for key, value in os.environ.items() if key in
               ('PATH', 'USER', 'LOGNAME', 'LANG', 'http_proxy', 'https_proxy', 'all_proxy')}
        env = {**env, 'HOME': str(work if host == 'codex' else Path.home()), 'TMPDIR': str(root),
               'CODEX_HOME': str(root / 'cli'), 'XDG_CONFIG_HOME': str(work / '.config'),
               'CANTRIP_DICTIONARY': str(book), 'PYTHONDONTWRITEBYTECODE': '1'}
        skill = plugin / SKILL
        before = {p: p.read_bytes() for p in (book, cfg, skill)}
        prompt = CASES[language][case]
        command = (codex(work, env, prompt + '\n' + LIMITS[language], model) if host == 'codex'
                   else claude(work, env, prompt, language))
        result = run(command, work, env)
        if any(p.read_bytes() != content for p, content in before.items()):
            raise RuntimeError('fixture changed')
        if result.returncode:
            errors = (result.stdout + result.stderr).lower()
            return 'failed', {'exit': result.returncode, 'cause': [term for term in
                ('auth', 'permission', 'missing', 'flag', 'model', 'unknown', 'config', 'unsupported',
                 'network', 'sandbox', 'profile', 'stream', 'limit', '401', '403', '429', 'not supported',
                 'eperm', 'eacces', 'not permitted', 'not logged', 'login', 'tools') if term in errors]}
        events = [json.loads(line) for line in result.stdout.splitlines() if line.strip()]
        actual_model = next((e.get('model') for e in events if e.get('subtype') == 'init'), model)
        return trace(events), {'model': actual_model,
                               'events': [e.get('item', {}).get('type', e['type']) for e in events],
                               'tools': [part['name'] for e in events
                                         for part in e.get('message', {}).get('content', [])
                                         if part.get('type') == 'tool_use'],
                               'reads': [dict(success=e['item'].get('exit_code') == 0,
                                              skill=str(SKILL) in e['item']['command'],
                                              config='config.json' in e['item']['command'],
                                              book='words.md' in e['item']['command'])
                                         for e in events if e['type'] == 'item.completed' and
                                         e.get('item', {}).get('type') == 'command_execution']}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('host', choices=['codex', 'claude'])
    parser.add_argument('checkout', type=Path)
    parser.add_argument('--case', nargs='+', choices=CASES['zh'])
    parser.add_argument('--language', choices=CASES, default='zh')
    parser.add_argument('--model', help='A model identifier supported by your Codex account')
    args = parser.parse_args(argv)
    if args.host == 'codex' and not args.model:
        parser.error('Specify --model for Codex')
    source = args.checkout.resolve()
    signature = hashlib.sha256((source / SKILL).read_bytes()).hexdigest()
    print(json.dumps(dict(host=args.host, skill=signature, language=args.language, turn=1)), flush=True)
    control, ok = False, True
    for case in args.case or CASES[args.language]:
        try:
            evidence, details = probe(args.host, source, case, args.language, args.model)
        except (subprocess.TimeoutExpired, OSError, json.JSONDecodeError) as exc:
            evidence, details = 'failed', {'cause': type(exc).__name__}
        verdict = classify(case, evidence, control)
        print(json.dumps(dict(case=case, evidence=evidence, verdict=verdict, **details)), flush=True)
        ok = ok and verdict in ('hit', 'correct-skip')
        if evidence == 'failed':
            break
        control = control or evidence in ('skill', 'read')
    return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
