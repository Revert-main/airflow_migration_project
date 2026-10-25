#!/usr/bin/env python3
"""bundle_verify.py -- check the USB bundle against BOTH machines, by content.

Why by content and not by path: the bundle was assembled from mint files, from
Windows files, and from files that exist in both. Path mapping is a guess that
rots the moment something is renamed; a sha256 is the file's own record of what
it is. So: hash every bundle file once, and ask each machine for a list of
"sha256  path" for the trees the bundle could have come from. A bundle file
that matches a hash on either side is verified; one that matches nothing is
reported with its size, because "no live counterpart" is a finding, not a
detail to skip.

    python3 bundle_verify.py                     # verify this bundle
    python3 bundle_verify.py --root DIR          # verify any directory
    python3 bundle_verify.py --index-only        # (re)build the Windows index

Nothing about the path or the machine is baked in: --root takes any tree, --index
takes any "sha256  path" listing, and --roots adds trees on this box to match
against. The same check answers "does this copy match what I have?" for any set
of files, which is what makes it worth keeping.

The Windows side is indexed by running sha256sum inside WSL over the project
trees and handing back one text file, so the transfer is kilobytes rather than
the whole tree.
"""
import argparse
import hashlib
import os
import subprocess
import sys

USB = "/media/mint/4449-0226/thisgood-backup-2026-10-14"   # the default, not a rule
WIN_INDEX = "/tmp/opencode/windows_index.txt"
CRED = os.path.expanduser("~/.config/whatisthis/smb.credentials")
PROJ = "/mnt/c/Users/User/airflow_migration_project"
# trees the bundle was built from, on mint
MINT_ROOTS = [
    "/home/mint/whatisthis",
    "/home/mint/whatisthis-knowledge",
    "/home/mint/.config/systemd/user",
    "/home/mint/.config/opencode/skills/rag-v1",
    "/home/mint/.config/opencode/skills/js-code-sandbox",
    "/home/mint/thiscode-portable",
    "/tmp/opencode",          # where the tools written today actually live
    "/home/mint",
]
# _originals is NOT skipped: the bundle carries it, and the whole point of
# this method is that nothing gets to hide behind a skip rule.
SKIP_DIRS = {".git", "node_modules", "__pycache__", "pgdata", ".cache",
             ".venv", "venv", "site-packages", "blobs", "browser_root_dump"}


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def build_windows_index():
    """Hash the Windows trees inside WSL and bring the list back, not the files."""
    trees = ["%s/dags" % PROJ, "%s/data" % PROJ, "%s/bin" % PROJ,
             "%s/iso_builder" % PROJ, "%s/chocolate_server" % PROJ]
    inner = "for t in %s; do [ -d \"$t\" ] && find \"$t\" -type f " \
            "! -path '*/node_modules/*' ! -path '*/.git/*' -size -8M " \
            "-print0 2>/dev/null | xargs -0 -r sha256sum; done" % " ".join(trees)
    out_on_wsl = "%s/data/bundle_index_wsl.txt" % PROJ
    script = "{ %s ; } > %s 2>/dev/null; wc -l < %s" % (inner, out_on_wsl, out_on_wsl)
    p = subprocess.run(["python3", "/tmp/opencode/winrun.py", "bash", script],
                       capture_output=True, text=True, timeout=1800)
    if p.returncode != 0:
        print("windows index failed:", (p.stdout + p.stderr)[:200])
        return 0
    auth = "-U %s" % open(CRED).read().strip().replace("\n", "%")
    q = subprocess.run(["smbclient", "//192.168.108.1/Users", auth, "-c",
                        "get User/airflow_migration_project/data/bundle_index_wsl.txt "
                        + WIN_INDEX], capture_output=True, text=True)
    n = 0
    if os.path.isfile(WIN_INDEX):
        n = sum(1 for _ in open(WIN_INDEX, encoding="utf-8", errors="replace"))
    print("windows index: %s lines (%s)" % (n, (q.stdout or "").strip()[:60]))
    return n


def mint_index():
    idx = {}
    for root in MINT_ROOTS:
        if not os.path.isdir(root):
            continue
        for dp, dn, fn in os.walk(root):
            dn[:] = [d for d in dn if d not in SKIP_DIRS]
            # ~/.local/bin holds the thiscode wrapper, which the bundle
            # carries; skipping .local wholesale hid it from its own check
            if "/.opencode/" in dp or "/.local/share/" in dp or "/.local/state/" in dp:
                continue
            for n in fn:
                p = os.path.join(dp, n)
                try:
                    if os.path.getsize(p) > 64 * 1024 * 1024:
                        continue
                    idx.setdefault(sha256(p), p)
                except (OSError, UnicodeDecodeError):
                    continue
    return idx


def windows_index():
    idx = {}
    if not os.path.isfile(WIN_INDEX):
        return idx
    for line in open(WIN_INDEX, encoding="utf-8", errors="replace"):
        parts = line.strip().split(None, 1)
        if len(parts) == 2 and len(parts[0]) == 64:
            idx.setdefault(parts[0], parts[1])
    return idx


DEFAULT_ROOT, DEFAULT_INDEX = USB, WIN_INDEX


def main():
    global USB, WIN_INDEX
    ap = argparse.ArgumentParser(description="verify a tree by content hash")
    ap.add_argument("--root", default=DEFAULT_ROOT, help="tree to verify (default: this bundle)")
    ap.add_argument("--index", default=DEFAULT_INDEX, help="sha256  path listing of the other machine")
    ap.add_argument("--roots", nargs="*", default=None, help="extra local trees to match against")
    ap.add_argument("--index-only", action="store_true", help="rebuild the remote index and stop")
    a = ap.parse_args()
    USB, WIN_INDEX = a.root, a.index
    if a.roots:
        MINT_ROOTS.extend(a.roots)
    if a.index_only:
        return 0 if build_windows_index() else 1
    if not os.path.isdir(USB):
        print("bundle not mounted:", USB)
        return 1
    print("hashing the bundle ...")
    bundle = {}
    for dp, dn, fn in os.walk(USB):
        for n in sorted(fn):
            p = os.path.join(dp, n)
            rel = os.path.relpath(p, USB)
            try:
                bundle[rel] = (sha256(p), os.path.getsize(p))
            except OSError:
                continue
    print("  bundle files: %d" % len(bundle))
    print("hashing mint trees ...")
    m = mint_index()
    print("  mint files:   %d" % len(m))
    if not os.path.isfile(WIN_INDEX):
        print("building the windows index (one transfer, not the tree) ...")
        build_windows_index()
    w = windows_index()
    print("  windows files: %d" % len(w))

    on_mint, on_win, only_bundle = [], [], []
    for rel, (h, size) in sorted(bundle.items()):
        if h in m:
            on_mint.append((rel, m[h], size))
        elif h in w:
            on_win.append((rel, w[h], size))
        else:
            only_bundle.append((rel, size))
    print("\n== RESULT ==")
    print("  verified against mint        : %d" % len(on_mint))
    print("  verified against windows     : %d" % len(on_win))
    print("  no counterpart on either box : %d" % len(only_bundle))
    zero = [r for r, _s in only_bundle if _s == 0]
    if zero:
        print("    of which zero bytes (copy junk): %d" % len(zero))
        for r in zero[:10]:
            print("      %s" % r)
    if only_bundle:
        print("  -- files with no live counterpart:")
        for r, s in only_bundle[:25]:
            print("     %-58s %d B" % (r, s))
        if len(only_bundle) > 25:
            print("     ... and %d more" % (len(only_bundle) - 25))
    return 0 if not only_bundle else 2


if __name__ == "__main__":
    raise SystemExit(main())