"""End-to-end proof of the triage repair loop, run outside Airflow.

Same code the DAG runs, called directly so the result can be watched:

  1. read the live import errors from the Airflow API
  2. ask opencode for a corrected file
  3. apply it under the backup / parse / wait / prove / restore contract
  4. print the report

    .venv\Scripts\python.exe tools\triage_e2e_test.py [filename]
"""
import json
import sys
from pathlib import Path

PROJECT = Path(r"F:\Users\User\airflow_migration_project")
sys.path.insert(0, str(PROJECT / "tools"))

import airflow_apply_triage_fix as applier      # noqa: E402
import opencode_triage_client as gw             # noqa: E402

API = "http://127.0.0.1:8091/api/v2"
DAGS = PROJECT / "dags"

# The console on this box is cp874 (Thai), so a model answer containing a
# character outside that set -- an arrow, an em dash -- kills the print with
# a UnicodeEncodeError and takes the whole test with it. Everything goes to a
# UTF-8 file instead.
LOG = Path(r"F:\Users\User\AppData\Local\Temp\opencode\e2e_run.txt")
LOG.parent.mkdir(parents=True, exist_ok=True)
_fh = open(LOG, "w", encoding="utf-8")


def say(*parts):
    line = " ".join(str(p) for p in parts)
    _fh.write(line + "\n")
    _fh.flush()


errs = applier._api_errors(API)
say("import errors:", [e.get("filename") for e in errs])
if not errs:
    say("nothing to repair")
    sys.exit(0)

want = sys.argv[1] if len(sys.argv) > 1 else None
for e in errs:
    fname = e.get("filename")
    if want and fname != want:
        continue
    stack = (e.get("stack_trace") or "")[:1500]
    path = DAGS / fname
    src = path.read_text(encoding="utf-8") if path.exists() else ""
    prompt = (
        "An Airflow 3 DAG file on this box failed to import.\n"
        "file: %s\n"
        "current content:\n```python\n%s\n```\n"
        "traceback:\n%s\n\n"
        "Return the COMPLETE corrected file inside a single ```python code block. "
        "Keep the DAG id, the schedule and the task structure the same unless the "
        "traceback proves they are the problem. Change only what the traceback "
        "requires. Output the whole file, not a diff."
        % (fname, src[:4000], stack)
    )
    say("asking opencode for", fname, "...")
    got = gw.ask(prompt)
    say("model:", got["model"], "ms:", got["ms"])
    code = applier.extract_code_fence(got["text"])
    say("--- answer ---")
    say(got["text"][:2500])
    say("--- parseable code:", bool(code))
    if not code:
        continue
    rep = applier.apply_fix(path, code, api=API)
    say("--- apply report ---")
    say(json.dumps(rep, indent=2, ensure_ascii=False))
_fh.close()
