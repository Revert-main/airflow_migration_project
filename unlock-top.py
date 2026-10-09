"""Complete the TOP-LEVEL permission block on either machine.

Both agents are now fully allowed. The top-level block was written before the
tool list settled and never gained `patch`, `todoread` or `doom_loop` -- three
tools that exist in this opencode and are absent from the list. Absent means
"not set", so they fall back to the default, which for doom_loop means asking
before repeating an edit.

Rewrites only the block that starts at exactly two spaces of indent, which is
the top-level one; the agents' blocks sit at six.
"""
import json
import os
import re
import shutil
import sys

C = sys.argv[1]
Q = chr(34)
raw = open(C, encoding="utf-8").read()

ALLOW = ["edit", "write", "patch", "bash", "glob", "grep", "list",
         "webfetch", "websearch", "task", "skill", "todowrite", "todoread",
         "external_directory", "question", "plan_enter", "plan_exit",
         "doom_loop", "lsp"]


def sub(t):
    for n in sorted(set(re.findall(r"\{env:([A-Za-z_][A-Za-z0-9_]*)\}", t))):
        v = os.environ.get(n)
        t = t.replace("{env:%s}" % n, v if v else "true")
    return t


def body(indent):
    out = ['"*": "allow"']
    for t in ALLOW:
        if t == "read":
            out.append('"read": { "*": "allow", "*.env": "allow", '
                       '"*.env.*": "allow", "*.env.example": "allow" }')
        else:
            out.append('"%s": "allow"' % t)
    return ",\n".join(indent + l for l in out)


def miss(p):
    return [t for t in ALLOW if p.get(t) != "allow"] or ["none"]


def report(tag, d):
    for a in sorted(d.get("agent", {})):
        p = d["agent"][a].get("permission") or {}
        print("  %-6s agent %-11s keys=%-3d missing=%s"
              % (tag, a, len(p), miss(p)))
    print("  %-6s top level       keys=%-3d missing=%s"
          % (tag, len(d.get("permission", {})), miss(d.get("permission", {}))))


report("BEFORE", json.loads(sub(raw)))

m = re.search(r'(?m)^  "permission"\s*:\s*\{', raw)
if m is None:
    print("  no top-level permission block")
    raise SystemExit(1)
start = raw.index("{", m.start())

d = 0
ins = esc = False
end = None
for k in range(start, len(raw)):
    ch = raw[k]
    if ins:
        if esc:
            esc = False
        elif ch == "\\":
            esc = True
        elif ch == '"':
            ins = False
        continue
    if ch == '"':
        ins = True
    elif ch == "{":
        d += 1
    elif ch == "}":
        d -= 1
        if d == 0:
            end = k + 1
            break

cand = raw[:start] + "{\n" + body("    ") + "\n  }" + raw[end:]
after = json.loads(sub(cand))
report("AFTER", after)
print("  agents = %s  mcp = %d  size %d -> %d"
      % (sorted(after.get("agent", {})), len(after.get("mcp", {})), len(raw), len(cand)))

shutil.copy2(C, C + ".new")
open(C + ".new", "w", encoding="utf-8", newline="\n").write(cand)
os.replace(C + ".new", C)
print("  written")