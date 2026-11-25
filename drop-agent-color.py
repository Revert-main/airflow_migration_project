"""Remove the hardcoded colour from ONE agent, so it takes the theme's.

    python3 drop-agent-color.py <config> <agent>

Used because "let the theme decide" is not the same as setting a colour: the
key has to be gone, not given a value. opencode falls back to its own default
for an agent with no `color`.

Scoped to the named agent: the block is located by that agent's own opening key
and the `color` line is removed only inside it. The photal block sits right above
whatisthis and has the same shape, so a file-wide replace would hit both.
"""
import json
import os
import re
import shutil
import sys

C, agent = sys.argv[1], sys.argv[2]
Q = chr(34)
raw = open(C, encoding="utf-8").read()


def sub(t):
    """opencode substitutes {env:NAME} before parsing, so the file on disk is a
    template, not JSON. Substitute UNQUOTED: the placeholder usually sits inside
    quotes already and quoting it yields `""path""`."""
    for n in sorted(set(re.findall(r"\{env:([A-Za-z_][A-Za-z0-9_]*)\}", t))):
        v = os.environ.get(n)
        t = t.replace("{env:%s}" % n, v if v else "true")
    return t


def show(tag, d):
    for a in sorted(d.get("agent", {})):
        print("  %-6s %-11s color=%s" % (tag, a, d["agent"][a].get("color")))
    print("  %-6s colour keys in file: %d" % (tag, d.get("__ncol__", "?")))


before = json.loads(sub(raw))
ncol = raw.count(Q + "color" + Q)
for a in sorted(before["agent"]):
    print("  BEFORE %-11s color=%s" % (a, before["agent"][a].get("color")))
print("  BEFORE colour keys in file:", ncol)

agent_at = raw.index(Q + agent + Q + ": {")
at = raw.index("{", agent_at)

# the colour line belonging to this agent: first one after its opening brace
m = re.search(r'(?m)^\s*"color"\s*:\s*"[^"]*",\n', raw[at:])
if m is None:
    print("  %s has no colour line -- nothing written" % agent)
    raise SystemExit(0)

start = at + m.start()
stop = at + m.end()
line = raw[start:stop]
print("  removing: %s" % line.strip())

cand = raw[:start] + raw[stop:]
after = json.loads(sub(cand))
for a in sorted(after["agent"]):
    print("  AFTER  %-11s color=%s" % (a, after["agent"][a].get("color")))
print("  AFTER  colour keys in file:", cand.count(Q + "color" + Q))
print("  agents=%s  mcp=%d  size %d -> %d"
      % (sorted(after["agent"]), len(after["mcp"]), len(raw), len(cand)))

shutil.copy2(C, C + ".new")
open(C + ".new", "w", encoding="utf-8", newline="\n").write(cand)
os.replace(C + ".new", C)
print("  written")

# time: real 2026-10-26T15:11:22.325Z  |  warped 2026-10-26T15:13:12.222Z (+00:01:49.898)  |  5.0x  |  saved 109.898s  |  real 00:00:54.949  |  modelled 00:02:44.847  |  timesession: saved by the session that wrote it
