#!/usr/bin/env python3
"""brain - disk-backed memory where capacity equals brain (H:\\brain).

Why (owner, 2026-10-14): RAM is 6 GB and swap is already half used; the
Windows box carries tens of TB of UNUSED drive (H: alone = 17.5 TB free).
Borrow that as the long-term brain: append-only JSONL per owner, greppable,
no server, no index to corrupt. Small files per owner; the drive is the
capacity, the file naming is the index.

Layout:  H:\\brain\\<owner>.jsonl     one line per record
         H:\\brain\\_pins.json        the pin_work state rides along here

Usage (works in WSL at /mnt/h/brain and anywhere the share is mounted):
    python3 brain.py add <owner> <kind> <text...>
    python3 brain.py search <substring> [--owner NAME] [--limit N]
    python3 brain.py tail <owner> [--limit N]

Record: {"ts": iso, "owner": .., "kind": .., "text": ..} -- text stays one
line (newlines become spaces) so the file remains greppable forever.
"""

import datetime
import json
import os
import sys

BRAIN = os.environ.get("BRAIN_DIR") or (
    "/mnt/h/brain" if os.path.isdir("/mnt/h") else
    os.path.expanduser("~/brain"))


def _path(owner):
    return os.path.join(BRAIN, "%s.jsonl" % owner.replace("/", "_"))


def add(owner, kind, text):
    os.makedirs(BRAIN, exist_ok=True)
    rec = {"ts": datetime.datetime.now(datetime.timezone.utc).isoformat(
               timespec="seconds"),
           "owner": owner, "kind": kind, "text": " ".join(text.split())}
    with open(_path(owner), "a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    return rec


def search(needle, owner=None, limit=20):
    hits = []
    owners = [owner] if owner else [
        f[:-6] for f in sorted(os.listdir(BRAIN)) if f.endswith(".jsonl")]
    for o in owners:
        p = _path(o)
        if not os.path.exists(p):
            continue
        with open(p, encoding="utf-8") as f:
            for line in f:
                if needle.lower() in line.lower():
                    hits.append(line.rstrip())
                    if len(hits) >= limit:
                        return hits
    return hits


def tail(owner, limit=10):
    p = _path(owner)
    if not os.path.exists(p):
        return []
    with open(p, encoding="utf-8") as f:
        return [l.rstrip() for l in f][-limit:]


def main(argv):
    if len(argv) < 2:
        print("brain dir: %s" % BRAIN)
        print(__doc__.strip().splitlines()[0])
        return 1
    cmd = argv[1]
    if cmd == "add" and len(argv) >= 5:
        rec = add(argv[2], argv[3], " ".join(argv[4:]))
        print(json.dumps(rec, ensure_ascii=False))
        return 0
    if cmd == "search" and len(argv) >= 3:
        owner = None
        limit = 20
        rest = argv[2:]
        if "--owner" in rest:
            i = rest.index("--owner")
            owner = rest[i + 1]
            del rest[i:i + 2]
        if "--limit" in rest:
            i = rest.index("--limit")
            limit = int(rest[i + 1])
            del rest[i:i + 2]
        for h in search(" ".join(rest), owner=owner, limit=limit):
            print(h)
        return 0
    if cmd == "tail" and len(argv) >= 3:
        for l in tail(argv[2]):
            print(l)
        return 0
    print("usage: add <owner> <kind> <text> | search <needle> [--owner x] "
          "[--limit n] | tail <owner>")
    return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))

# time: real 2026-12-16T04:04:04.499Z  |  warped 2026-12-16T04:04:25.832Z (+00:00:13.117)  |  5.0x  |  saved 13.117s  |  real 00:00:06.559  |  modelled 00:00:19.676  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
