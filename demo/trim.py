"""Speeds up the stretches of a recorded demo where Claude Code was working, so the moments the row is read keep their time.

Usage: python3 demo/trim.py <in.cast> <out.cast> [factor, default 6]
drive.py --record writes <in.cast>.busy.json: when each turn started and when the row had its judgment.
asciinema v3 casts store the interval before each event, which is what gets divided.
"""
import json
import sys

src, dst = sys.argv[1], sys.argv[2]
factor = float(sys.argv[3]) if len(sys.argv) > 3 else 6.0
header, *lines = open(src, encoding='utf-8').read().splitlines()
meta = json.loads(header)
assert meta['version'] == 3, 'needs an asciinema v3 cast'
# A second at each end stays at full speed: the header's start time is whole seconds.
busy = [(a + 1, b - 1) for a, b in json.load(open(src + '.busy.json'))]
at, out = float(meta['timestamp']), [header]
# The end of the run (the pane leaving the alternate screen, tmux saying it exited) is not part of the demo.
leaving = [i for i, line in enumerate(lines) if '?1049l' in line or '[server exited]' in line]
lines = lines[: leaving[0]] if leaving else lines
for line in lines:
    interval, kind, text = json.loads(line)
    at += interval
    fast = any(a <= at <= b for a, b in busy)
    out.append(json.dumps([round(interval / factor if fast else interval, 3), kind, text], ensure_ascii=False))
open(dst, 'w', encoding='utf-8').write('\n'.join(out) + '\n')
