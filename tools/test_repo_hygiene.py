#!/usr/bin/env python3
"""Unit tests for repo_hygiene.py in a throwaway git repository.

Nothing in the real project is modified. The cases cover the two failure modes
found on this box: a generated time trailer on an otherwise unchanged file, and
a concurrent writer that adds a second stamped file during --apply.
"""

from __future__ import annotations

import contextlib
import io
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
repo_hygiene = __import__("repo_hygiene")

STAMP = "// time: real 2026-11-26T12:00:00.000Z\n"


def git(cwd: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", *args], cwd=str(cwd), stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, check=True,
    )
    return result.stdout.decode("utf-8", "replace")


class HygieneTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory(prefix="hygiene-test-")
        self.root = Path(self.tmp.name)
        git(self.root, "init", "-q")
        git(self.root, "config", "user.name", "Test")
        git(self.root, "config", "user.email", "test@example.invalid")
        (self.root / "generated.cjs").write_text("const x = 1;\n", encoding="utf-8")
        (self.root / "real.cjs").write_text("const y = 2;\n", encoding="utf-8")
        (self.root / "deleted.cjs").write_text("const z = 3;\n", encoding="utf-8")
        git(self.root, "add", ".")
        git(self.root, "commit", "-qm", "base")

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_normalise_removes_stamp_and_crlf(self) -> None:
        raw = ("const x = 1;\r\n" + STAMP.replace("\n", "\r\n")).encode("utf-8")
        self.assertEqual(repo_hygiene.normalise(raw),
                         repo_hygiene.normalise(b"const x = 1;\n"))

    def test_classify_separates_generated_real_and_deleted(self) -> None:
        (self.root / "generated.cjs").write_text("const x = 1;\r\n" + STAMP,
                                                 encoding="utf-8")
        (self.root / "real.cjs").write_text("const y = 99;\n", encoding="utf-8")
        (self.root / "deleted.cjs").unlink()
        report = repo_hygiene.classify(self.root)
        self.assertEqual(report["generated_only"], ["generated.cjs"])
        real = {item["path"] for item in report["real_changes"]}
        self.assertEqual(real, {"real.cjs", "deleted.cjs"})

    def test_apply_restores_index_and_worktree_from_head(self) -> None:
        (self.root / "generated.cjs").write_text("const x = 1;\n" + STAMP,
                                                 encoding="utf-8")
        git(self.root, "add", "generated.cjs")
        result = subprocess.run(
            [sys.executable, str(HERE / "repo_hygiene.py"),
             "--apply", "--root", str(self.root)],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr.decode("utf-8", "replace"))
        self.assertEqual((self.root / "generated.cjs").read_text(encoding="utf-8"),
                         "const x = 1;\n")
        self.assertEqual(git(self.root, "diff", "--cached", "--name-only"), "")
        self.assertEqual(repo_hygiene.classify(self.root)["modified"], 0)

    def test_apply_repeats_when_a_second_writer_stamps_again(self) -> None:
        # Both files are stamped. A scripted classifier mimics a release gate
        # revealing one new stamped file on each pass, so the test is deterministic.
        for name in ("generated.cjs", "real.cjs"):
            path = self.root / name
            path.write_text(path.read_text(encoding="utf-8") + STAMP, encoding="utf-8")
        original = repo_hygiene.classify
        sequence = [["generated.cjs"], ["real.cjs"], []]
        calls: list[list[str]] = []

        def scripted(root: Path) -> dict:
            report = original(root)
            report["generated_only"] = sequence[min(len(calls), len(sequence) - 1)]
            report["generated_count"] = len(report["generated_only"])
            calls.append(report["generated_only"])
            return report

        stdout = io.StringIO()
        with mock.patch.object(sys, "argv", ["repo_hygiene.py", "--apply",
                                              "--root", str(self.root)]), \
             mock.patch.object(repo_hygiene, "classify", scripted), \
             contextlib.redirect_stdout(stdout):
            code = repo_hygiene.main()
        self.assertEqual(code, 0)
        self.assertIn("pass 1:", stdout.getvalue())
        self.assertEqual(len(calls), 3)
        self.assertEqual(repo_hygiene.classify(self.root)["modified"], 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
