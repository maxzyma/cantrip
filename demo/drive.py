"""Plays the demo in a real Claude Code session, as the person would, and checks its ledger.

It lays out demo/project in <dir>/work, starts Claude Code there in a private tmux server, sends the
first task, presses `more` and the top cue with mouse events, writes after the name it filled what to use it on, sends a
plain confirmation, then runs check.py. The session holds this checkout of cantrip and no user settings,
so none of the person's other plugins draw into the recording; auto mode answers its permission prompts. Claude Code asks once whether to trust a new folder; give a
<dir> you have trusted before, or answer that question yourself in the pane (`tmux -S <dir>/tmux.sock attach`).

Usage: python3 demo/drive.py <dir> [--plugin-dir <cantrip checkout, default this one>] [--width <columns, default 80>]
                             [--record <file.cast>] [--language zh|en] [--press <name>]   (asciinema records the pane; each step then pauses to be read)
"""
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
# What the person types, and the row's own words, in each `language`.
SAY = {
    'zh': {'task': '订单日报的测试挂了（tests/test_orders.py），帮我修好', 'done': '好，先这样',
           'own': {'横展': '一下：别的日报有没有同样的日期问题？', '': '：看一下这次的改动'},
           'brand': '锦囊', 'more': '展开', 'less': '收起', 'quiet': '这轮没有合适', 'pending': ('本轮结束后匹配', '匹配中')},
    'en': {'task': 'The orders report test is failing (tests/test_orders.py). Please fix it.', 'done': 'Good, that will do.',
           'own': {'Premortem': ' this fix before I ship it: what would break first?', '': ': look at this change'},
           'brand': 'Cantrip', 'more': 'more', 'less': 'less', 'quiet': 'no cue fits', 'pending': ('matching after this turn', 'matching…')},
}


def cells(text: str) -> int:
    return sum(2 if ord(c) >= 0x2E80 else 1 for c in text)


class Pane:
    def __init__(self, root: Path):
        self.sock = str(root / 'tmux.sock')

    def tmux(self, *args: str) -> str:
        done = subprocess.run(['tmux', '-S', self.sock, *args], capture_output=True, text=True)
        if done.returncode:
            sys.exit(f'tmux {args[0]}: {done.stderr.strip()}')
        return done.stdout

    def screen(self) -> list[str]:
        return self.tmux('capture-pane', '-p', '-t', 'demo').split('\n')

    def wait(self, ready, timeout: float = 240) -> list[str]:
        end = time.time() + timeout
        while time.time() < end:
            lines = self.screen()
            if ready('\n'.join(lines)):
                return lines
            time.sleep(0.5)
        sys.exit('timed out; the pane reads:\n' + '\n'.join(self.screen()[-20:]))

    def type(self, text: str) -> None:
        self.tmux('send-keys', '-t', 'demo', '-l', text)
        self.tmux('send-keys', '-t', 'demo', 'Enter')

    def click(self, row: int, col: int) -> None:
        for end in 'Mm':
            self.tmux('send-keys', '-t', 'demo', '-l', f'\x1b[<0;{col};{row}{end}')


def after_turn(say: dict):
    # The turn is over and the row has its judgment: cues, or the quiet notice.
    return lambda text: (say['brand'] in text and not any(p in text for p in say['pending'])
                         and ('◆' in text or '◇' in text or say['quiet'] in text) and 'esc to interrupt' not in text)


def main() -> int:
    root = Path(sys.argv[1]).resolve()
    plugin = sys.argv[sys.argv.index('--plugin-dir') + 1] if '--plugin-dir' in sys.argv else None
    width = sys.argv[sys.argv.index('--width') + 1] if '--width' in sys.argv else '80'
    say = SAY[sys.argv[sys.argv.index('--language') + 1] if '--language' in sys.argv else 'zh']
    prefer = sys.argv[sys.argv.index('--press') + 1] if '--press' in sys.argv else None
    cast = sys.argv[sys.argv.index('--record') + 1] if '--record' in sys.argv else None
    pause = (lambda: time.sleep(2.5)) if cast else (lambda: None)
    shutil.rmtree(root / 'work', ignore_errors=True)
    shutil.rmtree(root / 'config', ignore_errors=True)
    shutil.copytree(HERE / 'project', root / 'work')
    (root / 'config' / 'cantrip').mkdir(parents=True)
    (root / 'config' / 'cantrip' / 'config.json').write_text(f'{{"language": "{"en" if say is SAY["en"] else "zh"}"}}\n')
    # No user settings: the session holds cantrip alone, none of the person's other plugins, hooks or permissions.
    claude = ['claude', '--setting-sources', 'project,local', '--plugin-dir', plugin or str(HERE.parent),
              '--permission-mode', 'auto']
    pane = Pane(root)
    busy: list[list[float]] = []

    def turn(timeout: float = 300) -> list[str]:
        start = time.time()
        lines = pane.wait(after_turn(say), timeout)
        busy.append([start, time.time()])
        return lines

    # A run left over on this private socket: only sessions this script started live there.
    subprocess.run(['tmux', '-S', pane.sock, 'kill-server'], capture_output=True)
    command = ' '.join(f"'{a}'" for a in claude)
    pane.tmux('new-session', '-d', '-s', 'demo', '-x', width, '-y', '40', '-c', str(root / 'work'),
              f'env -u TMUX XDG_CONFIG_HOME={root}/config {command}')
    pane.tmux('set', '-g', 'status', 'off')
    recorder = cast and subprocess.Popen(
        ['asciinema', 'rec', '--headless', '--overwrite', '--window-size', f'{width}x40', '--idle-time-limit', '3',
         '--command', f'tmux -S {pane.sock} attach -t demo', cast],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        pane.wait(lambda t: say['brand'] in t, 60)
        pause()
        pane.type(say['task'])
        lines = turn()
        row = next(i for i, l in enumerate(lines) if say['brand'] in l)
        pause()
        if say['more'] in lines[row]:
            pane.click(row + 1, cells(lines[row][: lines[row].index(say['more'])]) + 2)
            lines = pane.wait(lambda t: say['less'] in t, 10)
            row = next(i for i, l in enumerate(lines) if say['brand'] in l)
            pause()
            pause()
        cue = lines[row + 1] if say['less'] in lines[row] else lines[row]
        # --press <name>: that cue when the row offers it, else the top one; the run says which.
        wanted = [l for l in lines[row:] if prefer and prefer in l and any(m in l for m in '◆◇')]
        cue = wanted[0] if wanted else cue
        print('pressed:', cue.strip(), flush=True)
        if not any(m in cue for m in '◆◇'):
            raise SystemExit('no cue on the row:\n' + '\n'.join(lines[row - 2:]))
        mark = next(i for i, c in enumerate(cue) if c in '◆◇')
        pane.click(next(i for i, l in enumerate(lines) if l is cue) + 1, cells(cue[:mark]) + 3)
        time.sleep(1)
        pause()
        # The press filled the name alone; what to use it on is the person's to write.
        pane.tmux('send-keys', '-t', 'demo', '-l', next(v for k, v in say['own'].items() if k in cue))
        time.sleep(1)
        pause()
        print('\n'.join(pane.screen()[row - 1:]), flush=True)
        pane.tmux('send-keys', '-t', 'demo', 'Enter')
        time.sleep(3)
        turn()
        pause()
        pane.type(say['done'])
        time.sleep(3)
        print('\n'.join(turn()[-12:]), flush=True)
        pause()
        pause()
    finally:
        pane.tmux('kill-server')
        if recorder:
            recorder.wait(10)
            # When Claude was working, for demo/trim.py to speed those stretches up.
            Path(cast + '.busy.json').write_text(json.dumps(busy))
    return subprocess.run([sys.executable, str(HERE / 'check.py'), str(root)]).returncode


if __name__ == '__main__':
    sys.exit(main())
