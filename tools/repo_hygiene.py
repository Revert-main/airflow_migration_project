#!/usr/bin/env python3
"""Classify working-tree churn and restore only files changed by generated noise.

``cd_airflow`` appends a ``time: real ...`` trailer to every file it touches,
and some editors rewrite CRLF. Neither is source code. After a release gate the
working tree can therefore show more than a thousand modified files even when
no source changed.

A file is treated as generated-only when its bytes match HEAD after both sides
are normalised: CRLF -> LF and generated time trailers removed. A file with a
real edit is never restored. The default mode is a read-only dry run; writes
require ``--apply``. Nothing is deleted and untracked files are reported but
never touched.

Usage:
    python tools/repo_hygiene.py                  # read-only report
    python tools/repo_hygiene.py --json           # machine-readable report
    python tools/repo_hygiene.py --apply          # restore generated-only files
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Iterable

# cd_airflow trailers start with a comment marker on its own line. The same
# expression is applied to HEAD and the working tree, so a trailer that was
# deliberately committed is preserved when --apply restores that file.
STAMP = re.compile(
    r"^\s*(?://|#|<!--|;|--|/\*)?\s*time:\s*real\s+\d{4}-\d{2}-\d{2}T[^\r\n]*$"
)


def git(root: Path, *args: str, input_bytes: bytes | None = None) -> bytes:
    """Run git in the repository root and return raw stdout."""
    result = subprocess.run(
        ["git", *args],
        cwd=str(root),
        input=input_bytes,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(
            "git %s failed: %s" % (" ".join(args), result.stderr.decode("utf-8", "replace").strip())
        )
    return result.stdout


def normalise(raw: bytes) -> bytes:
    """Canonical form used for comparison; binary files are left untouched."""
    if b"\x00" in raw:
        return raw
    text = raw.decode("utf-8", "replace")
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    kept = [line for line in text.split("\n") if not STAMP.match(line)]
    return "\n".join(kept).rstrip("\n").encode("utf-8")


def head_blobs(root: Path, paths: Iterable[str]) -> dict[str, bytes]:
    """Read many HEAD blobs through one ``git cat-file --batch`` process."""
    wanted = list(paths)
    if not wanted:
        return {}
    proc = subprocess.Popen(
        ["git", "cat-file", "--batch"],
        cwd=str(root),
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    assert proc.stdin is not None and proc.stdout is not None
    out: dict[str, bytes] = {}
    for path in wanted:
        # cat-file expects an object expression, not a path.
        proc.stdin.write(("HEAD:" + path).encode("utf-8") + b"\n")
        proc.stdin.flush()
        header = proc.stdout.readline().decode("utf-8", "replace").strip()
        parts = header.split()
        if len(parts) != 3 or parts[1] != "blob":
            raise RuntimeError("cannot read HEAD blob for %s: %s" % (path, header))
        size = int(parts[2])
        payload = proc.stdout.read(size)
        proc.stdout.read(1)  # trailing newline
        out[path] = payload
    proc.stdin.close()
    try:
        proc.wait(timeout=30)
    finally:
        # classify() runs several times in one --apply, so leaked pipes from
        # --batch accumulate and show up as ResourceWarnings under tests.
        proc.stdout.close()
        if proc.stderr is not None:
            proc.stderr.close()
    return out


def classify(root: Path) -> dict:
    """Return a report describing every tracked modified file."""
    # Compare against HEAD, not just the unstaged index: another session may
    # have staged a change that still needs classification.
    changed = [p for p in git(root, "diff", "HEAD", "--name-only", "-z").split(b"\0") if p]
    paths = [p.decode("utf-8", "replace") for p in changed]
    blobs = head_blobs(root, paths)
    generated: list[str] = []
    real: list[dict[str, object]] = []
    binary: list[str] = []
    for path in paths:
        baseline = blobs[path]
        work_path = root / path
        if not work_path.is_file():
            # A deletion is a real change, never something to restore blindly.
            real.append({"path": path, "size": 0})
            continue
        work = work_path.read_bytes()
        if b"\x00" in baseline or b"\x00" in work:
            binary.append(path)
            continue
        if normalise(baseline) == normalise(work):
            generated.append(path)
        else:
            real.append({"path": path, "size": len(work)})
    untracked = [
        line[3:]
        for line in git(root, "status", "--porcelain").decode("utf-8", "replace").splitlines()
        if line.startswith("??")
    ]
    return {
        "root": str(root),
        "modified": len(paths),
        "generated_only": generated,
        "generated_count": len(generated),
        "real_changes": real,
        "real_count": len(real),
        "binary_skipped": binary,
        "untracked": untracked,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="restore generated-only files")
    parser.add_argument("--json", action="store_true", help="print the full JSON report")
    parser.add_argument("--root", default=".", help="repository root (default: current directory)")
    parser.add_argument("--max-passes", type=int, default=4,
                        help="restore passes when another writer keeps restamping (default: 4)")
    args = parser.parse_args()

    root = Path(args.root).resolve()
    try:
        root = Path(git(root, "rev-parse", "--show-toplevel").decode("utf-8").strip())
        report = classify(root)
    except (RuntimeError, OSError) as exc:
        print("repo_hygiene error: %s" % exc, file=sys.stderr)
        return 2

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print("modified=%d generated_only=%d real_changes=%d binary=%d untracked=%d"
              % (report["modified"], report["generated_count"], report["real_count"],
                 len(report["binary_skipped"]), len(report["untracked"])))
        print("real changes kept:")
        for item in report["real_changes"]:
            print("  " + str(item["path"]))
        print("untracked (never touched):")
        for path in report["untracked"]:
            print("  " + path)

    if not args.apply:
        print("dry run: no files changed; pass --apply to restore generated-only files")
        return 0

    # A release gate can still be stamping files while this runs. One pass used
    # to report clean and then leave a fresh wave of trailers behind. Repeat a
    # bounded number of times, and fail loudly if a writer is still active.
    restored = 0
    after = report
    for pass_no in range(1, max(1, args.max_passes) + 1):
        targets = after["generated_only"]
        if not targets:
            break
        for path in targets:
            # HEAD, not the index: a staged generated-only change must not
            # survive through a checkout from the index.
            git(root, "checkout", "HEAD", "--", path)
            restored += 1
        after = classify(root)
        if after["generated_count"]:
            print("pass %d: %d new generated-only file(s) appeared; repeating"
                  % (pass_no, after["generated_count"]))
    print("restored=%d remaining_generated=%d remaining_real=%d"
          % (restored, after["generated_count"], after["real_count"]))
    if after["generated_count"]:
        print("repo_hygiene error: another writer is still stamping files; "
              "rerun when the release gate is idle", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
