"""The same unlock as unlock-whatisthis.py, written for the Linux guest.

Run with the env loaded, because the config is a {env:NAME} template:

    . ~/opencode-portable/env.sh && python3 unlock-whatisthis.py \
        ~/.config/opencode/opencode.json

What it changes and why: joy was the only block that was locked and is already
cleared. whatisthis lists its tools one at a time and has no "*" key, which
opencode reads as "not set" rather than "allowed" -- so the tools it never
mentions fall back to the default and can ask. Written out by name, the block
is explicit and a tool added by a future opencode release is not silently
allowed.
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


def report(tag, d):
    def miss_of(p):
        return [t for t in ALLOW if p.get(t) != "allow"] or ["none"]
    for a in sorted(d.get("agent", {})):
        p = d["agent"][a].get("permission") or {}
        print("  %-6s %-11s color=%-9s keys=%-3d missing=%s"
              % (tag, a, d["agent"][a].get("color"), len(p), miss_of(p)))
    p = d.get("permission", {})
    print("  %-6s %-11s keys=%-3d missing=%s"
          % (tag, "(top level)", len(p), miss_of(p)))


report("BEFORE", json.loads(sub(raw)))

# Which agent is missing a "*" key? That is the one to rewrite.
target = None
d0 = json.loads(sub(raw))
for a in sorted(d0.get("agent", {})):
    p = d0["agent"][a].get("permission") or {}
    if any(p.get(t) != "allow" for t in ALLOW):
        target = a
        break
if target is None:
    print("  every agent is already fully allowed -- nothing written")
    raise SystemExit(0)
print("  target: %s" % target)

agent_at = raw.index(Q + target + Q + ": {")
perm_at = raw.index(Q + "permission" + Q + ": {", agent_at)

d = 0
ins = esc = False
end = None
for k in range(perm_at, len(raw)):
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

inner = re.search(r"\n(\s*)", raw[perm_at:end]).group(1)
cand = (raw[:perm_at]
        + Q + "permission" + Q + ": {\n" + body(inner) + "\n" + inner[:-2] + "}"
        + raw[end:])

after = json.loads(sub(cand))
report("AFTER", after)
print("  mcp blocks = %d   size %d -> %d"
      % (len(after.get("mcp", {})), len(raw), len(cand)))

shutil.copy2(C, C + ".new")
open(C + ".new", "w", encoding="utf-8", newline="\n").write(cand)
os.replace(C + ".new", C)
print("  written")