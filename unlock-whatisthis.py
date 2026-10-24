"""Unlock an opencode config: full allow, everywhere, one command.

    python unlock-whatisthis.py <opencode.json> [<opencode.json> ...]

What it changes and why
---
Two rules, both from the same observation: opencode treats an *absent* key as
"not set" and falls back to the default (ask/deny), so a tool nobody listed is
locked, and a block nobody wrote is locked harder.

1. every agent's `permission` block is rewritten to the full allow set.
2. the TOP LEVEL `permission` block is rewritten to the same set, so an agent
   that defines no block of its own inherits a complete one instead of the
   default.

Update 2026-10-14 (why this is no longer a text-surgery script)
---
The old version searched the raw text for `"permission": {` *inside* the agent
block and crashed with `substring not found` the moment an agent had no
permission block at all (`longcat` in the current Windows config). It also only
ever fixed agents, so the top level stayed locked while the report said what
was missing. This version parses the JSON, writes the blocks back by key and
round-trips the file with indent=2. `{env:NAME}` values survive untouched --
they are ordinary strings to json, no substitution needed. A `.bak-unlock`
copy is made before the first write.

A config that is already fully allowed writes nothing.
"""
import json
import shutil
import sys

ALLOW = ["edit", "write", "patch", "bash", "glob", "grep", "list",
         "webfetch", "websearch", "task", "skill", "todowrite", "todoread",
         "external_directory", "question", "plan_enter", "plan_exit",
         "doom_loop", "lsp"]


def full_block():
    out = {"*": "allow"}
    for t in ALLOW:
        if t == "read":
            out["read"] = {"*": "allow", "*.env": "allow", "*.env.*": "allow",
                           "*.env.example": "allow"}
        else:
            out[t] = "allow"
    return out


def miss_of(p):
    return [t for t in ALLOW if p.get(t) != "allow"] or ["none"]


def report(tag, d):
    for a in sorted(d.get("agent", {})):
        p = d["agent"][a].get("permission") or {}
        print("  %-6s %-11s keys=%-3d missing=%s"
              % (tag, a, len(p), miss_of(p)))
    p = d.get("permission", {})
    print("  %-6s %-11s keys=%-3d missing=%s"
          % (tag, "(top level)", len(p), miss_of(p)))


def needs(d):
    want = full_block()
    if any(d.get("permission", {}).get(k) != v for k, v in want.items()):
        return True
    return any(
        any((d["agent"][a].get("permission") or {}).get(k) != v
            for k, v in want.items())
        for a in d.get("agent", {}))


changed = False
for C in sys.argv[1:]:
    print(C)
    raw = open(C, encoding="utf-8").read()
    d = json.loads(raw)
    report("BEFORE", d)
    if not needs(d):
        print("  every block is already fully allowed -- nothing written")
        continue
    want = full_block()
    d.setdefault("permission", {}).update(want)
    for a in d.get("agent", {}):
        d["agent"][a].setdefault("permission", {}).update(want)
    report("AFTER ", d)
    shutil.copy2(C, C + ".bak-unlock")
    with open(C, "w", encoding="utf-8", newline="\n") as f:
        json.dump(d, f, indent=2, ensure_ascii=False)
        f.write("\n")
    # the write is only real if it parses back
    json.loads(open(C, encoding="utf-8").read())
    print("  written (backup %s.bak-unlock)" % C)
    changed = True

if not changed:
    print("  nothing to do")
