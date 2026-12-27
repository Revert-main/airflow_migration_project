"""Prove that the retention moves files to the archive and never deletes one.

Run from Windows:
    .venv\Scripts\python.exe tools/test_summary_prune.py
"""
import importlib.util
import shutil
import sys
from pathlib import Path

PROJECT = Path(r"C:\Users\User\airflow_migration_project")
TMP = Path(r"F:\Users\User\AppData\Local\Temp\opencode\prune_test")
SUM = TMP / "summaries"
ARCH = TMP / "summaries_archive"

# Rebuild the fixture: 300 files for one dag, plus the two files that are not
# ours (latest.json and a hand-written note).
shutil.rmtree(TMP, ignore_errors=True)
SUM.mkdir(parents=True)
ARCH.mkdir(parents=True)
for i in range(300):
    (SUM / ("testdag-20261110-%06d.json" % i)).write_text("{}", encoding="utf-8")
(SUM / "latest.json").write_text("{}", encoding="utf-8")
(SUM / "hand_written.txt").write_text("mine", encoding="utf-8")

# Load the module with the fixture's directories.
spec = importlib.util.spec_from_file_location("infinity_summary", PROJECT / "dags" / "infinity_summary.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
mod.SUMMARY_DIR = SUM
mod.ARCHIVE_DIR = ARCH
mod.KEEP_PER_DAG = 240

before = len(list(SUM.iterdir()))
mod._prune("testdag")
after = len(list(SUM.iterdir()))
archived = len(list(ARCH.iterdir()))

checks = []
checks.append(("kept window respected", len([p for p in SUM.iterdir() if p.name.startswith("testdag-")]) == 240))
checks.append(("older files were archived, not deleted", archived == 60))
checks.append(("nothing lost", before == after + archived))
checks.append(("latest.json untouched", (SUM / "latest.json").exists()))
checks.append(("a file that is not ours is untouched", (SUM / "hand_written.txt").exists()))
checks.append(("the newest file stayed", (SUM / "testdag-20261110-000299.json").exists()))
checks.append(("the oldest file moved", not (SUM / "testdag-20261110-000000.json").exists()
               and (ARCH / "testdag-20261110-000000.json").exists()))

ok = True
for label, good in checks:
    ok = ok and good
    print("  %-46s %s" % (label, "ok" if good else "FAIL"))
print("summaries %d -> %d, archived %d" % (before, after, archived))
print("PRUNE TEST %s" % ("PASS" if ok else "FAIL"))
sys.exit(0 if ok else 1)
