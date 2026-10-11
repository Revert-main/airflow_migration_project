"""Same PowerShell schedule as the Windows DAG, running natively on Ubuntu.

This is the local copy of infinity_ps_opencode_schedule. It reads the same two
files the Windows side reads -- dags/ps_schedule.json for the jobs and
dags/ps_plan.json for the declared targets -- so there is one table, not two,
and editing either file changes what both Airflows run.

What differs is only what cannot be the same. PowerShell lives on the Windows
host, reached over /mnt/c, so a .ps1 job still goes through that exe. A .py job
runs with this venv's interpreter instead of the Windows one. The opencode
gateway is the local one on 127.0.0.1:4096, not the Windows instance the WSL
side talks to.

Written in English like every other file in this project.
"""

from __future__ import annotations

import datetime as dt
import json
import subprocess
import sys
import time
from pathlib import Path

from airflow.decorators import dag, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DAGS_DIR = PROJECT_ROOT / "dags"
SCHEDULE_FILE = DAGS_DIR / "ps_schedule.json"
PLAN_FILE = DAGS_DIR / "ps_plan.json"
OUT_ROOT = PROJECT_ROOT / "deploy_out" / "ps_runs"

# pwsh still runs on the Windows host. There is no PowerShell on this box and
# no package for it; this is a Windows exe reached over /mnt/c, which is how
# everything Windows-side is reached here.
PWSH = "/mnt/c/Program Files/PowerShell/7/pwsh.exe"
PYTHON = sys.executable

TZ = dt.timezone(dt.timedelta(hours=7))  # UTC+7, the project's clock

# Measured working on this box 2026-10-06: uv installed cpython-3.13.16 under
# ~/.local/share/uv/python, apache-airflow 3.3.2 went into ~/.venvs/airflow,
# and `airflow db migrate` created the sqlite metadata db at
# ~/airflow-ubuntu/airflow.db. Airflow needs python < 3.15 and the system
# interpreter here is 3.14.4, which is why the venv is not the system python.
PROVEN_MODELS = {("opencode", "space-bunny-free")}


def _now() -> dt.datetime:
    return dt.datetime.now(TZ)


def _stamp(moment: dt.datetime) -> str:
    return moment.astimezone(TZ).isoformat(timespec="seconds")


def _win(path: Path) -> str:
    """A /mnt/c path spelled the way Windows addresses it."""
    text = str(path)
    if text.startswith("/mnt/c/"):
        return "C:" + text[len("/mnt/c"):].replace("/", "\\")
    return text


def _load_schedule() -> list[dict]:
    """The jobs whose UTC+7 time has come, newest first, disabled rows skipped."""
    data = json.loads(SCHEDULE_FILE.read_text(encoding="utf-8"))
    defaults = data.get("defaults", {})
    now = _now()
    due: list[dict] = []
    for row in data.get("jobs", []):
        if not row.get("enabled", True):
            print(f"skip {row.get('id')}: disabled in the schedule file")
            continue
        hh, _, mm = str(row.get("at", "00:00")).partition(":")
        when = now.replace(hour=int(hh), minute=int(mm), second=0, microsecond=0)
        if when > now:
            continue
        # A row whose script is not runnable here is still shown, not silently
        # dropped: health_check names a DAG file, which is what produced exit
        # 127 on the Windows side. The row keeps its identity so the table shows
        # what was attempted.
        if not (PROJECT_ROOT / str(row.get("script", ""))).exists():
            print(f"{row.get('id')}: {row.get('script')} not under "
                  f"{PROJECT_ROOT}, will fall back to the windows tree")
        job = dict(row)
        job["agent"] = row.get("agent", defaults.get("agent", "build"))
        job["model"] = row.get("model", defaults.get("model", "opencode/space-bunny-free"))
        job["provider"] = row.get("provider", defaults.get("provider", "opencode"))
        job["scheduled_at"] = _stamp(when)
        due.append(job)
    due.sort(key=lambda j: j["scheduled_at"], reverse=True)
    print(f"{len(due)} job(s) due at {_stamp(now)}")
    return due


@dag(
    dag_id="ubuntu_ps_schedule",
    start_date=dt.datetime(2026, 10, 6, tzinfo=TZ),
    schedule="*/30 * * * *",
    catchup=False,
    max_active_runs=1,
    tags=["ubuntu", "powershell", "opencode", "schedule"],
    default_args={"owner": "whatisthis", "retries": 0},
    doc_md=__doc__,
)
def ubuntu_ps_schedule() -> None:

    @task
    def load_plan() -> dict:
        jobs = _load_schedule()
        bad = [f"{j['id']}={j['provider']}/{j['model']}" for j in jobs
               if (j["provider"], j["model"].split("/", 1)[-1]) not in PROVEN_MODELS]
        if bad:
            raise ValueError("unproven model(s): " + ", ".join(bad)
                             + f"  proven: {sorted(PROVEN_MODELS)}")
        return {"run_id": _now().strftime("%Y%m%dT%H%M%S"),
                "jobs": jobs, "job_count": len(jobs)}

    @task
    def run_powershell(plan: dict) -> dict:
        """Run each due job and record the real exit code and output.

        A .ps1 goes through pwsh on the Windows host, because that is where
        PowerShell is. A .py runs with this venv, which is the difference that
        matters on a native install: the Windows one needs its own venv path
        that does not exist here.
        """
        rows = []
        for job in plan["jobs"]:
            script = job["script"]
            target = PROJECT_ROOT / script
            if not target.exists():
                alt = Path("/mnt/c/Users/User/airflow_migration_project") / script
                target = alt if alt.exists() else target
            if not target.exists():
                rows.append({"id": job["id"], "script": script,
                             "agent": job["agent"], "model": job["model"],
                             "ok": False, "exit": 127, "ms": 0,
                             "output": f"{script} not found"})
                continue

            if script.endswith(".py"):
                argv = [PYTHON, str(target)]
            elif script.endswith(".ps1"):
                if not Path(PWSH).exists():
                    rows.append({"id": job["id"], "script": script,
                                 "agent": job["agent"], "model": job["model"],
                                 "ok": False, "exit": 127, "ms": 0,
                                 "output": f"no pwsh at {PWSH}"})
                    continue
                argv = [PWSH, "-NoProfile", "-File", _win(target)]
            else:
                argv = [PYTHON, str(target)]
            argv += [str(a) for a in job.get("args", [])]

            t0 = time.monotonic()
            try:
                proc = subprocess.run(argv, capture_output=True, text=True,
                                      cwd=str(PROJECT_ROOT),
                                      timeout=int(job.get("timeout", 600)),
                                      stdin=subprocess.DEVNULL)
                rc = proc.returncode
                tail = (proc.stdout or proc.stderr or "").strip()[-400:]
            except subprocess.TimeoutExpired:
                rc, tail = 124, "timed out"
            except Exception as exc:  # noqa: BLE001 - recorded, never swallowed
                rc, tail = 125, f"{type(exc).__name__}: {exc}"
            rows.append({"id": job["id"], "script": script,
                         "label": job.get("label"),
                         "agent": job["agent"], "model": job["model"],
                         "ok": rc == 0, "exit": rc,
                         "ms": int((time.monotonic() - t0) * 1000),
                         "output": tail})
            print(f"{job['id']}: exit={rc} {tail[:110]}")
        if not rows:
            # Nothing enabled for this hour is a normal outcome, not a failure.
            # Raising here fails the whole DAG on every run whose schedule file
            # has nothing enabled, which is most of them. The downstream tasks
            # iterate over results["runs"], so returning an empty list lets them
            # do nothing and the run goes green instead of red.
            return {"runs": [], "note": "no due jobs: nothing enabled for this hour"}
        return {"runs": rows}

    @task
    def ask_opencode(plan: dict, results: dict) -> dict:
        """Hand each result to the local opencode gateway with the row's agent."""
        import urllib.error
        import urllib.request

        base = "http://127.0.0.1:4096"
        answers = []
        for row in results["runs"]:
            prompt = (
                f"A scheduled job ran on this Ubuntu box.\n"
                f"job id: {row['id']}\nscript: {row.get('script')}\n"
                f"exit code: {row['exit']}\noutput tail:\n{row.get('output', '')}\n\n"
                f"Answer in at most three lines: did it do what its label claims, "
                f"and what is the one thing to look at next."
            )
            try:
                req = urllib.request.Request(
                    f"{base}/session",
                    data=json.dumps({"title": f"ubuntu-{row['id']}-{plan['run_id']}"}).encode(),
                    headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=20) as resp:
                    session = json.loads(resp.read()).get("id")
            except Exception as exc:  # noqa: BLE001
                answers.append({"id": row["id"], "ok": False, "error": str(exc)[:200]})
                continue

            provider, _, model = row.get("model", "opencode/space-bunny-free").partition("/")
            payload = json.dumps({
                "model": {"providerID": provider,
                          "modelID": model or "space-bunny-free"},
                "agent": row["agent"],
                "parts": [{"type": "text", "text": prompt}],
            }).encode()
            req = urllib.request.Request(f"{base}/session/{session}/message",
                                         data=payload,
                                         headers={"Content-Type": "application/json"})
            t0 = time.monotonic()
            try:
                with urllib.request.urlopen(req, timeout=180) as resp:
                    msg = json.loads(resp.read())
            except Exception as exc:  # noqa: BLE001
                answers.append({"id": row["id"], "ok": False, "error": f"{type(exc).__name__}: {exc}"})
                continue
            info = msg.get("info", {})
            text = " ".join(p.get("text", "") for p in msg.get("parts", [])
                            if p.get("type") == "text").strip()
            err = (info.get("error") or {}).get("data", {}).get("message")
            answers.append({"id": row["id"], "ok": not err,
                            "agent": info.get("agent"),
                            "model": f"{info.get('providerID')}/{info.get('modelID')}",
                            "session": session,
                            "tokens": (info.get("tokens") or {}).get("total"),
                            "ms": int((time.monotonic() - t0) * 1000),
                            "error": err, "text": text[:600]})
            print(f"{row['id']}: agent={info.get('agent')} "
                  f"tokens={(info.get('tokens') or {}).get('total')} err={err}")
        # Only fail when jobs actually ran and opencode failed for all of them.
        # any() over an empty list is False, so guarding on "answers" first keeps
        # the no-work case green while still catching a genuine outage.
        if answers and not any(a.get("ok") for a in answers):
            raise RuntimeError(f"no opencode answer: {answers}")
        return {"answers": answers}

    @task
    def record(plan: dict, results: dict, answers: dict) -> dict:
        """The table the schedule was asked to produce, written as one file."""
        out = OUT_ROOT / plan["run_id"]
        out.mkdir(parents=True, exist_ok=True)
        started = _now()
        table = {
            "run_id": plan["run_id"],
            "dag_id": "ubuntu_ps_schedule",
            "host": "ubuntu-2604",
            "started_at": _stamp(started),
            "finished": False,
            "jobs": results["runs"],
            "answers": answers["answers"],
        }
        table["finished"] = True
        table["finished_at"] = _stamp(_now())
        (out / "schedule_table.json").write_text(
            json.dumps(table, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"table -> {out / 'schedule_table.json'}")
        return {"path": str(out / "schedule_table.json"), "rows": len(results["runs"])}

    plan = load_plan()
    results = run_powershell(plan)
    answers = ask_opencode(plan, results)
    record(plan, results, answers)


ubuntu_ps_schedule()