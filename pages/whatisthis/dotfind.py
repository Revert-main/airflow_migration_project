#!/usr/bin/env python3
"""Find dot-prefixed files and directories, including deep ones.

Why this exists
---------------
The `glob` tool cannot see them reliably, and the failure is quiet: a pattern
with no matches returns "No files found", which reads the same whether the tree
is empty or the pattern is the problem. Measured on this box, 2026-10-06:

    path=/home/ubuntu/.config/opencode  pattern=*            -> 8 hits, dotfiles included
    path=/home/ubuntu                   pattern=.*           -> 13 hits
    path=/home/ubuntu                   pattern=.*/*         -> No files found
    path=/home/ubuntu                   pattern=.config/*    -> No files found

So a dot is fine as the *last* segment of a pattern, and fine as the `path`
argument, and broken as an intermediate segment. Half the configuration on a
Linux box lives under a dot directory, so this hides exactly the files that
matter most: `~/.config/opencode/opencode.json`, `~/.config/whatisthis/smb.credentials`,
`~/.opencode/`, `~/.agents/`.

This walks the tree instead of matching patterns, so nothing is skipped.

The walk reports dot-prefixed entries only, which is what the name says. A
file like `~/.config/whatisthis/smb.credentials` is not dot-prefixed, so it does
not appear here even though it is one of the files worth knowing about; use
`--any` to list everything and sort it out by eye.

Usage
-----
    python3 dotfind.py                       # dot entries under the home directory
    python3 dotfind.py /etc                  # somewhere else
    python3 dotfind.py ~ --depth 3           # how deep to go, default 2
    python3 dotfind.py ~ --name credentials   # only names containing this
    python3 dotfind.py ~ --files             # files only, no directories
    python3 dotfind.py ~ --any               # everything, not just dot entries
    python3 dotfind.py ~ --all               # do not prune node_modules and friends
    python3 dotfind.py ~ --json              # machine readable

Pruned by default because they are large and never what is being looked for:
node_modules, .git, .cache, __pycache__, .venvs, venv, .npm, .local/share,
snap. `--all` turns that off.
"""

import argparse
import json
import os
import sys

PRUNE = {"node_modules", ".git", ".cache", "__pycache__", ".venvs", "venv",
         ".npm", ".pnpm-store", ".rustup", ".cargo", "snap", "site-packages"}
# kept even though they are large, because that is what people are looking for
KEEP_BIG = {".opencode", ".config", ".local", ".venvs"}


def fmt_size(n):
    for unit in ("B", "K", "M", "G", "T"):
        if n < 1024 or unit == "T":
            return "%d%s" % (n, unit) if unit == "B" else "%.1f%s" % (n, unit)
        n /= 1024.0


def walk(root, depth, name_filter, keep, want_any=False,
         dirs_only=False, files_only=False):
    """Yield (path, is_dir, size) for every entry under root.

    Dot-prefixed by default. want_any=True reports every entry instead, which is
    how you get at the files that matter but are not named with a leading dot.

    dirs_only and files_only filter what is *reported*. Neither stops the walk:
    the walk always descends, because the point of this file is to reach dot
    entries nested inside directories that have no dot at all.
    """
    root = os.path.abspath(os.path.expanduser(root))
    if not os.path.isdir(root):
        return
    base_depth = root.rstrip(os.sep).count(os.sep)
    for dirpath, dirnames, filenames in os.walk(root):
        # dirpath == root is the starting level, so its children count as 0.
        # The off-by-one here made every --depth N behave as N-1 and silently
        # returned nothing for a directory whose only entry was one level down.
        here = 0 if dirpath.rstrip(os.sep) == root.rstrip(os.sep) \
            else dirpath.rstrip(os.sep).count(os.sep) - base_depth
        if here >= depth:
            dirnames[:] = []
            continue
        # Prune noisy trees, but never the ones a person is actually hunting in.
        # Note this must not filter on the leading dot: `--files` still descends
        # through dot directories to reach the dot files inside them.
        dirnames[:] = sorted(
            d for d in dirnames if d not in PRUNE or d in KEEP_BIG or keep)
        for entry in sorted(dirnames):
            if not want_any and not entry.startswith("."):
                continue
            if name_filter and name_filter not in entry:
                continue
            if files_only:
                continue
            full = os.path.join(dirpath, entry)
            total = 0
            for d2, _, f2 in os.walk(full):
                for f in f2:
                    try:
                        total += os.path.getsize(os.path.join(d2, f))
                    except OSError:
                        pass
                if not keep and d2.count(os.sep) - base_depth > depth + 2:
                    break
            yield full, True, total
        for entry in sorted(filenames):
            if dirs_only:
                continue
            if not want_any and not entry.startswith("."):
                continue
            if name_filter and name_filter not in entry:
                continue
            full = os.path.join(dirpath, entry)
            try:
                size = os.path.getsize(full)
            except OSError:
                size = 0
            yield full, False, size


def main():
    ap = argparse.ArgumentParser(add_help=True)
    ap.add_argument("root", nargs="?", default="~")
    ap.add_argument("--depth", type=int, default=2)
    ap.add_argument("--name", default=None)
    ap.add_argument("--files", action="store_true", help="files only")
    ap.add_argument("--dirs", action="store_true",
                    help="directories only (still descends through non-dot dirs)")
    ap.add_argument("--all", action="store_true", help="do not prune anything")
    ap.add_argument("--any", action="store_true",
                    help="list every entry, not only dot-prefixed ones")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()

    rows = list(walk(a.root, a.depth, a.name, a.all,
                     want_any=a.any, dirs_only=a.dirs, files_only=a.files))

    if a.json:
        print(json.dumps([
            {"path": p, "dir": d, "size": s} for p, d, s in rows], indent=1))
        return 0

    root = os.path.abspath(os.path.expanduser(a.root))
    if not rows:
        print("no %sentries under %s at depth %d"
              % ("" if a.any else "dot ", root, a.depth))
        return 0
    print("%-6s %9s  %s" % ("kind", "size", "path"))
    for p, d, s in rows:
        print("%-6s %9s  %s" % ("dir" if d else "file", fmt_size(s), p))
    ndir = sum(1 for _, d, _ in rows if d)
    print("\n%d entr%s (%d dir, %d file) under %s, depth %d"
          % (len(rows), "y" if len(rows) == 1 else "ies", ndir,
             len(rows) - ndir, root, a.depth))
    return 0


if __name__ == "__main__":
    sys.exit(main())