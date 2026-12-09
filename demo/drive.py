"""Plays the demo in a real Claude Code session, as the person would, and checks its ledger.

It lays out demo/project in <dir>/work, starts Claude Code there in a private tmux server, sends the
first task, presses `more` and the top cue with mouse events, sends what the press filled, sends a
plain confirmation, then runs check.py. The session holds this checkout of cantrip and no user settings,
so none of the person's other plugins draw into the recording; auto mode answers its permission prompts. Claude Code asks once whether to trust a new folder; give a
<dir> you have trusted before, or answer that question yourself in the pane (`tmux -S <dir>/tmux.sock attach`).

Usage: python3 demo/drive.py <dir> [--plugin-dir <cantrip checkout, default this one>] [--width <columns, default 80>]
"""
import shutil
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
TASK = '订单日报的测试挂了（tests/test_orders.py），帮我修好'
DONE = '好，先这样'
PENDING = ('本轮结束后匹配', '匹配中', 'matching')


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


def row_after_turn(text: str) -> bool:
    # The turn is over and the row has its judgment: cues, or the quiet notice.
    return '锦囊' in text and not any(p in text for p in PENDING) and ('◆' in text or '◇' in text or '这轮没有合适' in text) and 'esc to interrupt' not in text


def main() -> int:
    root = Path(sys.argv[1]).resolve()
    plugin = sys.argv[sys.argv.index('--plugin-dir') + 1] if '--plugin-dir' in sys.argv else None
    width = sys.argv[sys.argv.index('--width') + 1] if '--width' in sys.argv else '80'
    shutil.rmtree(root / 'work', ignore_errors=True)
    shutil.rmtree(root / 'config', ignore_errors=True)
    shutil.copytree(HERE / 'project', root / 'work')
    (root / 'config' / 'cantrip').mkdir(parents=True)
    (root / 'config' / 'cantrip' / 'config.json').write_text('{"language": "zh"}\n')
    # No user settings: the session holds cantrip alone, none of the person's other plugins, hooks or permissions.
    claude = ['claude', '--setting-sources', 'project,local', '--plugin-dir', plugin or str(HERE.parent),
              '--permission-mode', 'auto']
    pane = Pane(root)
    # A run left over on this private socket: only sessions this script started live there.
    subprocess.run(['tmux', '-S', pane.sock, 'kill-server'], capture_output=True)
    command = ' '.join(f"'{a}'" for a in claude)
    pane.tmux('new-session', '-d', '-s', 'demo', '-x', width, '-y', '40', '-c', str(root / 'work'),
              f'env -u TMUX XDG_CONFIG_HOME={root}/config {command}')
    try:
        pane.wait(lambda t: '锦囊' in t, 60)
        pane.type(TASK)
        time.sleep(3)
        lines = pane.wait(row_after_turn)
        row = next(i for i, l in enumerate(lines) if '锦囊' in l)
        if '展开' in lines[row]:
            pane.click(row + 1, cells(lines[row][: lines[row].index('展开')]) + 2)
            lines = pane.wait(lambda t: '收起' in t, 10)
            row = next(i for i, l in enumerate(lines) if '锦囊' in l)
        cue = lines[row + 1] if '收起' in lines[row] else lines[row]
        mark = next(i for i, c in enumerate(cue) if c in '◆◇')
        pane.click(next(i for i, l in enumerate(lines) if l is cue) + 1, cells(cue[:mark]) + 3)
        time.sleep(1)
        print('\n'.join(pane.screen()[row - 1:]), flush=True)
        pane.tmux('send-keys', '-t', 'demo', 'Enter')
        time.sleep(3)
        pane.wait(row_after_turn, 300)
        pane.type(DONE)
        time.sleep(3)
        print('\n'.join(pane.wait(row_after_turn)[-12:]), flush=True)
    finally:
        pane.tmux('kill-server')
    return subprocess.run([sys.executable, str(HERE / 'check.py'), str(root)]).returncode


if __name__ == '__main__':
    sys.exit(main())
