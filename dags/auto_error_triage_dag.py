# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:32.940372
"""auto_error_triage - the second tier: hand what the fixer could not fix to
opencode, and REALLY repair it.

Why this DAG exists (measured 2026-11-10):
  * import_error_doctor already auto-fixes only the provably-safe patterns
    (retries/retry_delay in DAG(), missing imports, etc.) and backs up every
    file. Everything else is reported, not touched -- and a report nobody
    reads is the same as no repair.
  * This DAG is the second tier. It asks opencode (the gateway on :4096, the
    same account the portal uses) for a corrected file, and then applies it
    under a contract: back up, parse the candidate before writing it, write
    it, wait for the scheduler to re-parse, and only call it a repair when
    the import error is actually GONE from the API. If it is not gone, the
    original file goes back.

  The first version of this DAG only wrote proposals to
  deploy_out/auto_triage/*.md. The user asked for real repairs, and a
  proposal nobody applies is not a repair.

What changed on 2026-11-10 and why (all measured):
  * The gateway call used the v1 spellings. opencode v2 moved every API path
    under /api, put Basic auth in front, and moved the model INTO the
    session. A v1 path answers 200 with the SPA html, so the call "worked"
    and returned nothing. tools/opencode_triage_client.py implements the v2
    sequence that brain.cjs already proved.
  * The model it asked for, opencode/mimo-v2.6-flash-free, had run out of the
    shared free quota: the gateway answers provider.free-limit with HTTP 429.
    Measured with tools/gw_model_probe.py: 7 of 10 candidates answered, 3
    did not. The client now tries several models and reports the provider
    error instead of waiting out the whole budget on a model that cannot
    answer.

House rules honoured here (same as system_guard / import_error_doctor):
  * never raise at import -- an exception here is itself an import error
  * every HTTP call has a timeout; a hung probe is a hung scheduler tick
  * a file is only ever written when it is currently IN an import error, the
    candidate parses, and the original has been backed up
  * a repair that cannot be proven is rolled back, not left in place
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sys
import urllib.request
from pathlib import Path

from airflow.sdk import dag, task

# The project moved from C: to F:; the /mnt/c copy is a stale read-only
# fragment (measured 2026-12-10: dr-xr-xr-x, writes get Permission denied).
# Derive the root from this file so the DAG follows the mount it runs from.
PROJECT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT / "deploy_out" / "auto_triage"
SHARED = PROJECT / "data" / "agent_memory" / "shared.md"
MEMORY_DIR = PROJECT / "data" / "agent_memory"
DAGS_DIR = PROJECT / "dags"
DUTY_OWNER = "songchang"
API = "http://127.0.0.1:8091/api/v2"

# The client and the applier are shared tools, not part of this file, so the
# same code can be run and tested from a plain shell -- which is how both
# were proven.
#
# The import is guarded, because an exception AT IMPORT TIME is itself an
# import error: this DAG would then be the thing it is supposed to repair.
sys.path.insert(0, str(PROJECT / "tools"))
try:
    import airflow_apply_triage_fix as applier      # noqa: E402
except Exception:                                   # noqa: BLE001
    applier = None
try:
    import opencode_triage_client as gw             # noqa: E402
except Exception:                                   # noqa: BLE001
    gw = None

# The model is chosen at run time from the gateway's own catalogue, because
# the free quota is shared and runs out per model. This is only the
# preference order inside the client.
PREFERRED_MODEL = os.environ.get("TRIAGE_MODEL") or None


def _alert(level: str, text: str) -> None:
    stamp = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = "\n[%s] [%s] auto_error_triage: %s" % (stamp, level.upper(), text[:800])
    try:
        MEMORY_DIR.mkdir(parents=True, exist_ok=True)
        with open(MEMORY_DIR / ("%s.md" % DUTY_OWNER), "a", encoding="utf-8") as f:
            f.write(line)
        with open(SHARED, "a", encoding="utf-8") as f:
            f.write(line)
    except Exception:
        pass
    print(line.strip(), flush=True)


def _log_shift(text: str, kind: str = "work") -> None:
    """The shift record lives on the Windows portal. From WSL it is reachable
    at 127.0.0.1:80 -- NOT at the LAN address: under VirtioProxy the distro
    shares the host's IP, so the host LAN literal from inside WSL is the
    distro's own address and nothing answers there."""
    body = json.dumps({"text": text[:1500], "kind": kind, "source": "photal"}).encode()
    for base in ("http://127.0.0.1:80", "http://127.0.0.1"):
        try:
            req = urllib.request.Request(base + "/api/truth/note", data=body,
                headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=15) as r:
                if r.status == 200:
                    return
        except Exception:
            continue


@dag(schedule="*/15 * * * *", start_date=dt.datetime(2026, 11, 10, tzinfo=dt.timezone.utc),
     catchup=False, max_active_runs=1, default_args={"owner": DUTY_OWNER, "retries": 0},
     tags=["auto", "triage", "import-errors", "auto-fix"])
def auto_error_triage() -> None:

    @task
    def collect_errors() -> dict:
        with urllib.request.urlopen(API + "/importErrors?limit=50", timeout=15) as r:
            errs = json.loads(r.read()).get("import_errors", [])
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%S")
        path = OUT_DIR / f"errors-{stamp}.json"
        path.write_text(json.dumps(errs, indent=2, ensure_ascii=False), encoding="utf-8")
        return {"count": len(errs), "path": str(path),
                "files": [e.get("filename") for e in errs[:10]]}

    @task
    def diagnose(errors: dict) -> dict:
        """Ask opencode for a corrected file for each import error."""
        if not errors.get("count"):
            return {"asked": 0, "note": "no import errors - nothing to send"}
        errs = json.loads(Path(errors["path"]).read_text(encoding="utf-8"))
        if gw is None or applier is None:
            return {"asked": 0, "note": "the triage tools did not import -- nothing was sent"}
        stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%S")
        results = []
        for e in errs:
            fname = e.get("filename", "?")
            stack = (e.get("stack_trace") or e.get("stack") or "")[:1500]
            dag_path = DAGS_DIR / fname
            source = ""
            try:
                source = dag_path.read_text(encoding="utf-8")
            except Exception:
                source = ""
            prompt = (
                "An Airflow 3 DAG file on this box failed to import.\n"
                "file: %s\n"
                "current content:\n```python\n%s\n```\n"
                "traceback:\n%s\n\n"
                "Return the COMPLETE corrected file inside a single ```python code block. "
                "Keep the DAG id, the schedule and the task structure the same unless the "
                "traceback proves they are the problem. Change only what the traceback "
                "requires. Output the whole file, not a diff."
                % (fname, source[:4000], stack)
            )
            try:
                got = gw.ask(prompt, model=PREFERRED_MODEL)
                code = applier.extract_code_fence(got["text"])
                md = OUT_DIR / f"triage-{Path(fname).stem}-{stamp}.md"
                md.write_text(
                    "# triage %s at %s\n\n## model: %s (session %s, %dms)\n\n"
                    "### traceback\n```\n%s\n```\n\n### answer\n%s\n"
                    % (fname, stamp, got["model"], got["session"], got["ms"], stack, got["text"]),
                    encoding="utf-8")
                results.append({"file": fname, "ok": bool(code), "model": got["model"],
                                "path": str(md), "code": code,
                                "note": "" if code else "the answer had no parseable code block"})
            except Exception as exc:
                results.append({"file": fname, "ok": False,
                                "error": "%s: %s" % (type(exc).__name__, exc)[:220]})
        asked = sum(1 for r in results if r.get("ok"))
        if asked:
            _alert("warn", "opencode answered for %d/%d import error(s); proposals in deploy_out/auto_triage/"
                   % (asked, len(results)))
        return {"asked": len(results), "ok": asked, "results": results}

    @task
    def repair(diagnosis: dict) -> dict:
        """Apply the proposals and PROVE each one worked.

        A file is only touched when it is currently in an import error, the
        proposed content parses, and the original has been backed up. The
        repair counts as done only when the import error is gone from the
        API; otherwise the original is put back.
        """
        results = []
        if applier is None:
            return {"fixed": 0, "rolled_back": 0,
                    "results": [], "error": "the applier did not import -- nothing was written"}
        for r in (diagnosis.get("results") or []):
            fname = r.get("file")
            code = r.get("code") or ""
            if not fname or not code:
                results.append({"file": fname, "applied": False,
                                "error": r.get("note") or r.get("error") or "no proposal"})
                continue
            dag_path = DAGS_DIR / fname
            if not dag_path.exists():
                results.append({"file": fname, "applied": False,
                                "error": "the file is not in dags/ any more"})
                continue
            rep = applier.apply_fix(dag_path, code, api=API)
            rep.pop("code", None)
            results.append(rep)
        fixed = [x for x in results if x.get("verified")]
        rolled = [x for x in results if x.get("restored")]
        if fixed:
            _alert("warn", "repaired %d import error(s) for real: %s"
                   % (len(fixed), ", ".join(x["file"] for x in fixed)))
            _log_shift("auto_error_triage repaired %d import error(s): %s"
                       % (len(fixed), ", ".join(x["file"] for x in fixed)), "fix")
        if rolled:
            _alert("critical", "could not prove %d fix(es); the original file(s) were restored: %s"
                   % (len(rolled), ", ".join(x["file"] for x in rolled)))
        if not fixed and not rolled:
            remaining = diagnosis.get("asked", 0)
            if remaining:
                _alert("critical", "%d import error(s) still open; nothing was written" % remaining)
        return {"fixed": len(fixed), "rolled_back": len(rolled), "results": results}

    @task
    def publish(errors: dict, diagnosis: dict, repair_report: dict) -> str:
        stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%S")
        report = OUT_DIR / f"triage-report-{stamp}.json"
        try:
            report.write_text(json.dumps({
                "at": dt.datetime.now(dt.timezone.utc).isoformat(),
                "errors": errors, "diagnosis": diagnosis, "repair": repair_report,
            }, indent=2, ensure_ascii=False), encoding="utf-8")
        except Exception as exc:
            _alert("warn", "could not write the triage report: %s" % exc)
        return str(report)

    e = collect_errors()
    d = diagnose(e)
    r = repair(d)
    publish(e, d, r)


auto_error_triage()
