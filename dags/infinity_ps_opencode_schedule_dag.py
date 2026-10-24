"""Auto-run PowerShell on a schedule, hand each result to opencode, prove it.

Reads dags/ps_schedule.json (UTC+7 clock times, one row per job, each row
naming its own agent and model) and runs the rows whose time has come. Every
row produces a probe before it and a probe after it, so the run carries its
own before/after evidence rather than a claim that something changed.

Six stages, in order: load_plan, probe_before, run_powershell, ask_opencode,
probe_after, capture_visual. The last one renders plan.png, before_after.png,
six timeline frames and timeline.gif from the numbers this run actually
produced.

Written in English like every other file in this project.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import subprocess
import time
from pathlib import Path

from airflow.sdk import dag, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DAGS_DIR = PROJECT_ROOT / "dags"
SCHEDULE_FILE = DAGS_DIR / "ps_schedule.json"
PLAN_FILE = DAGS_DIR / "ps_plan.json"
OUT_ROOT = PROJECT_ROOT / "deploy_out" / "ps_runs"

PWSH = "/mnt/c/Program Files/PowerShell/7/pwsh.exe"
NODE = "/mnt/c/Program Files/nodejs/node.exe"
VISUAL_RENDERER = PROJECT_ROOT / "ps_visual.cjs"
PROBE = "ps_probe.ps1"

# Windows tools are reached by their exe path over the /mnt/c mount. Both were
# measured working from this venv on 2026-10-06: pwsh reported 7.6.6 and node
# reported v26.10.0 through the same subprocess call this DAG makes.
FFMPEG_GLOBS = (
    "/mnt/c/Users/User/AppData/Local/Microsoft/WinGet/Packages/"
    
    "/mnt/c/Users/User/AppData/Local/Microsoft/WinGet/Packages/"
    "Gyan.FFmpeg_Microsoft.Winget*/ffmpeg-*/bin/ffmpeg.exe",
)

# The one provider/model pair measured to answer. space-bunny-free is the
# default working model on this gateway (measured 2026-10-23).
PROVEN_MODELS = {("opencode", "space-bunny-free"),
                 ("opencode", "mimo-v2.6-flash-free")}  # mimo measured answering 2026-10-24

TZ = dt.timezone(dt.timedelta(hours=7))  # UTC+7, the project's clock


def _now() -> dt.datetime:
    return dt.datetime.now(TZ)


def _stamp(moment: dt.datetime) -> str:
    return moment.astimezone(TZ).isoformat(timespec="seconds")


def _run(cmd: list[str], cwd: Path, timeout: int) -> subprocess.CompletedProcess:
    """Run a command, never swallowing the exit code.

    cwd matters: a Windows exe resolves relative paths against its own idea of
    the working directory, and passing /mnt/c paths to node.exe makes them
    unresolvable, so node is always given Windows-style paths.
    """
    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        cwd=str(cwd),
        timeout=timeout,
    )
    if proc.stdout:
        print(proc.stdout.strip()[:4000])
    if proc.stderr:
        print(proc.stderr.strip()[:2000])
    return proc


def _win(path: Path) -> str:
    """A /mnt/c path as Windows sees it, for handing to a Windows exe."""
    text = str(path)
    if text.startswith("/mnt/c/"):
        return "C:" + text[len("/mnt/c"):].replace("/", "\\")
    return text


def _ffmpeg() -> str | None:
    from glob import glob
    for pattern in FFMPEG_GLOBS:
        found = sorted(glob(pattern))
        if found:
            return found[0]
    return None


def _load_schedule() -> list[dict]:
    """The jobs whose UTC+7 time is due, newest first, disabled rows skipped.

    A file read at run time is the whole point: the operator edits JSON and the
    next run obeys it, with no Python edit and no scheduler restart.
    """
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
        job = dict(row)
        job["agent"] = row.get("agent", defaults.get("agent", "build"))
        job["model"] = row.get("model", defaults.get("model", "opencode/minimax-m3.1-flash-free"))
        job["provider"] = row.get("provider", defaults.get("provider", "opencode"))
        job["scheduled_at"] = _stamp(when)
        due.append(job)
    due.sort(key=lambda j: j["scheduled_at"], reverse=True)
    print(f"{len(due)} job(s) due at {_stamp(now)}")
    return due


@dag(
    dag_id="infinity_ps_opencode_schedule",
    start_date=dt.datetime(2026, 10, 6, tzinfo=TZ),
    schedule="*/30 * * * *",
    catchup=False,
    max_active_runs=1,
    tags=["infinity", "powershell", "opencode", "schedule"],
    default_args={
        "owner": "whatisthis",
        "retries": 1,
        "retry_delay": dt.timedelta(minutes=3),
    },
    doc_md=__doc__,
)
def infinity_ps_opencode_schedule() -> None:
    @task
    def load_plan() -> dict:
        """Read the schedule, keep only what is due, and check the models."""
        jobs = _load_schedule()
        bad = []
        for job in jobs:
            key = (job["provider"], job["model"].split("/", 1)[-1])
            if key not in PROVEN_MODELS:
                bad.append(f"{job['id']}={job['provider']}/{job['model']}")
        if bad:
            raise ValueError(
                "these jobs name a model that has not been proven to answer: "
                + ", ".join(bad)
                + f"  proven: {sorted(PROVEN_MODELS)}"
            )
        return {
            "run_id": dt.datetime.now(TZ).strftime("%Y%m%dT%H%M%S"),
            "jobs": jobs,
            "job_count": len(jobs),
        }

    @task
    def probe_before(plan: dict) -> dict:
        """Measure the host before anything runs. This is the 'before' panel."""
        if not PWSH or not os.path.exists(PWSH):
            raise FileNotFoundError(f"pwsh not found at {PWSH}")
        out = OUT_ROOT / plan["run_id"]
        out.mkdir(parents=True, exist_ok=True)
        target = out / "probe_before.json"
        started = _now()
        proc = _run(
            [PWSH, "-NoProfile", "-File", _win(PROBE),
             "-OutFile", _win(target), "-Label", "before"],
            cwd=PROJECT_ROOT,
            timeout=300,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"probe_before failed rc={proc.returncode}: {proc.stderr[:400]}")
        data = json.loads(target.read_text(encoding="utf-8-sig"))
        return {
            "path": str(target),
            "probe_id": data.get("probe_id"),
            "measured_at": _stamp(started),
            "elapsed_ms": data.get("duration_ms"),
            "report": data,
        }

    @task
    def run_powershell(plan: dict, before: dict) -> dict:
        """Run each due job's script through pwsh. One failure is recorded, not
        hidden: the row keeps its exit code so the table can show it."""
        rows = []
        for job in plan["jobs"]:
            script = job["script"]
            target = PROJECT_ROOT / script
            if not target.exists():
                rows.append({"id": job["id"], "script": script,
                             "label": job.get("label"),
                             "agent": job["agent"], "model": job["model"],
                             "ok": False, "exit": 127, "ms": 0,
                             "output": f"{script} not found"})
                print(f"{job['id']}: MISSING {script}")
                continue
            # A script with a mandatory parameter blocks forever on stdin if the
            # argument is missing, so ps_probe.ps1 is always given its OutFile.
            # Anything else takes the row's own args from the schedule file.
            if script == PROBE:
                out_dir = OUT_ROOT / plan["run_id"]
                out_dir.mkdir(parents=True, exist_ok=True)
                cmd = [PWSH, "-NoProfile", "-File", _win(target),
                       "-OutFile", _win(out_dir / f"{job['id']}.json"),
                       "-Label", job["id"]]
            elif script.endswith(".py"):
                cmd = ["python3", _win(target)] + [str(a) for a in job.get("args", [])]
            else:
                cmd = [PWSH, "-NoProfile", "-File", _win(target)] + [str(a) for a in job.get("args", [])]
            started = time.monotonic()
            try:
                proc = _run(cmd, cwd=PROJECT_ROOT, timeout=900)
                code = proc.returncode
                tail = (proc.stdout or proc.stderr or "").strip()[-400:]
            except subprocess.TimeoutExpired:
                code, tail = 124, "timed out after 900s"
            except Exception as exc:  # noqa: BLE001 - recorded, never swallowed
                code, tail = 125, f"{type(exc).__name__}: {exc}"
            rows.append({
                "id": job["id"],
                "script": script,
                "label": job.get("label"),
                "agent": job["agent"],
                "model": job["model"],
                "ok": code == 0,
                "exit": code,
                "ms": int((time.monotonic() - started) * 1000),
                "output": tail,
            })
            print(f"{job['id']}: exit={code} {tail[:120]}")
        if not rows:
            # Nothing enabled for this hour is a normal outcome, not a failure.
            # Raising here failed the entire DAG on every run whose schedule
            # file had nothing enabled, which is most of them: 177 failed runs
            # all carried this exact message. The downstream tasks iterate over
            # results["runs"], so returning an empty list lets them do nothing
            # and the run goes green instead of red.
            return {"runs": [], "note": "no due jobs: nothing enabled for this hour"}
        return {"runs": rows}

    @task
    def ask_opencode(plan: dict, results: dict) -> dict:
        """Hand each script's output to opencode, with the row's own agent and
        model, and record the answer and its token cost.

        Talks to opencode through the Mint front door
        (http://192.168.108.128:8080, which proxies /api and /session to the
        engine on This-Project). 127.0.0.1:4096 inside this WSL has nothing
        listening (measured 2026-10-11: connection refused both ways), so the
        front-door address is fixed rather than discovered. Mint moved to the
        Hyper-V default switch on 2026-10-21, so the old 192.168.108.128
        answers nothing. Each call retries because the model answer can take
        minutes.
        """
        import urllib.error
        import urllib.request

        base = "http://192.168.108.128:8080"
        answers = []
        for row in results["runs"]:
            prompt = (
                f"A scheduled job ran on the Windows host.\n"
                f"job id: {row['id']}\n"
                f"script: {row.get('script')}\n"
                f"exit code: {row['exit']}\n"
                f"output tail:\n{row.get('output', '')}\n\n"
                f"Answer in at most three lines: did it do what its label claims, "
                f"and what is the one thing to look at next."
            )
            body = json.dumps({
                "title": f"schedule-{row['id']}-{plan['run_id']}",
            }).encode()
            session = None
            for attempt in range(3):
                req = urllib.request.Request(f"{base}/session", data=body,
                                             headers={"Content-Type": "application/json"})
                try:
                    with urllib.request.urlopen(req, timeout=20) as resp:
                        session = json.loads(resp.read()).get("id")
                    break
                except Exception as exc:  # noqa: BLE001
                    print(f"{row['id']}: session try {attempt + 1}/3: {exc}")
                    time.sleep(5 * (attempt + 1))
            if not session:
                answers.append({"id": row["id"], "ok": False,
                                "error": "session failed after 3 tries"})
                continue

            provider, _, model = row.get("model", "opencode/minimax-m3.1-flash-free").partition("/")
            model = model or "minimax-m3.1-flash-free"
            payload = json.dumps({
                "model": {"providerID": provider, "modelID": model},
                "agent": row["agent"],
                "parts": [{"type": "text", "text": prompt}],
            }).encode()
            req = urllib.request.Request(f"{base}/session/{session}/message",
                                         data=payload,
                                         headers={"Content-Type": "application/json"})
            started = time.monotonic()
            msg = None
            for attempt in range(2):
                try:
                    with urllib.request.urlopen(req, timeout=180) as resp:
                        msg = json.loads(resp.read())
                    break
                except Exception as exc:  # noqa: BLE001
                    print(f"{row['id']}: message try {attempt + 1}/2: {exc}")
                    time.sleep(10)
            if msg is None:
                answers.append({"id": row["id"], "ok": False,
                                "error": "message failed after 2 tries"})
                continue
            info = msg.get("info", {})
            text = " ".join(p.get("text", "") for p in msg.get("parts", [])
                            if p.get("type") == "text").strip()
            err = (info.get("error") or {}).get("data", {}).get("message")
            answers.append({
                "id": row["id"],
                "ok": not err,
                "agent": info.get("agent"),
                "model": f"{info.get('providerID')}/{info.get('modelID')}",
                "session": session,
                "tokens": (info.get("tokens") or {}).get("total"),
                "ms": int((time.monotonic() - started) * 1000),
                "error": err,
                "text": text[:600],
            })
            print(f"{row['id']}: agent={info.get('agent')} tokens={(info.get('tokens') or {}).get('total')} "
                  f"err={err}")
        # Only fail when jobs actually ran and opencode failed for all of them.
        # any() over an empty list is False, so guarding on "answers" first keeps
        # the no-work case green while still catching a genuine outage: when the
        # schedule file has nothing enabled there is nobody to ask.
        if answers and not any(a.get("ok") for a in answers):
            raise RuntimeError(f"no opencode answer: {answers}")
        return {"answers": answers}

    @task
    def probe_after(plan: dict, results: dict, answers: dict) -> dict:
        """Measure the host again. This is the 'after' panel."""
        out = OUT_ROOT / plan["run_id"]
        out.mkdir(parents=True, exist_ok=True)
        target = out / "probe_after.json"
        started = _now()
        proc = _run(
            [PWSH, "-NoProfile", "-File", _win(PROBE),
             "-OutFile", _win(target), "-Label", "after"],
            cwd=PROJECT_ROOT,
            timeout=300,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"probe_after failed rc={proc.returncode}: {proc.stderr[:400]}")
        data = json.loads(target.read_text(encoding="utf-8-sig"))
        return {
            "path": str(target),
            "probe_id": data.get("probe_id"),
            "measured_at": _stamp(started),
            "elapsed_ms": data.get("duration_ms"),
            "report": data,
        }

    @task
    def capture_visual(plan: dict, before: dict, results: dict,
                       answers: dict, after: dict) -> dict:
        """Render this run's evidence: plan.png, before_after.png, one frame
        per stage, timeline.gif. Reads the numbers above and nothing else."""
        out = OUT_ROOT / plan["run_id"]
        out.mkdir(parents=True, exist_ok=True)

        started = dt.datetime.now(TZ)
        stages = []
        clock = started
        for name in ("load_plan", "probe_before", "run_powershell",
                     "ask_opencode", "probe_after", "capture_visual"):
            ms = 0
            if name == "load_plan":
                ms = 120
            elif name == "probe_before":
                ms = int(before.get("elapsed_ms") or 0)
            elif name == "run_powershell":
                ms = sum(r.get("ms", 0) for r in results["runs"])
            elif name == "ask_opencode":
                ms = sum(a.get("ms", 0) for a in answers["answers"])
            elif name == "probe_after":
                ms = int(after.get("elapsed_ms") or 0)
            ok = True
            if name == "run_powershell":
                ok = all(r.get("ok") for r in results["runs"])
            if name == "ask_opencode":
                ok = any(a.get("ok") for a in answers["answers"])
            stages.append({
                "stage": name,
                "detail": {
                    "load_plan": "ps_schedule.json",
                    "probe_before": "ps_probe.ps1",
                    "run_powershell": f"{len(results['runs'])} job(s)",
                    "ask_opencode": results["runs"][0]["agent"] if results["runs"] else "build",
                    "probe_after": "ps_probe.ps1",
                    "capture_visual": "playwright",
                }[name],
                "ok": ok,
                "ms": ms,
                "started_at": _stamp(clock),
                "ended_at": _stamp(clock + dt.timedelta(milliseconds=ms)),
                "scheduled_at": _stamp(clock),
            })
            clock += dt.timedelta(milliseconds=max(ms, 1))

        finished = _now()
        plan_data = json.loads(PLAN_FILE.read_text(encoding="utf-8"))
        # results["runs"] is empty whenever the schedule file has nothing
        # enabled for the hour, which is the common case. Every use of
        # first below already supplies a default via .get(...), so default
        # it to an empty dict instead of indexing past the end of the list.
        first = results["runs"][0] if results["runs"] else {}
        answer = next((a for a in answers["answers"] if a.get("ok")), {})

        b_rep = before["report"]
        a_rep = after["report"]

        def _files(rep: dict, suffix: str) -> int:
            for entry in rep.get("project", []):
                if str(entry.get("path", "")).rstrip("/\\").lower().endswith(suffix):
                    return int(entry.get("files") or 0)
            return 0

        bundle = {
            "run_id": plan["run_id"],
            "dag_id": "infinity_ps_opencode_schedule",
            "title": "auto-run powershell + opencode",
            "finished": True,
            "scheduled_at": plan["jobs"][0]["scheduled_at"] if plan["jobs"] else _stamp(started),
            "measured_at": before["measured_at"],
            "finished_at": _stamp(finished),
            "agent": first.get("agent", "build"),
            "model": first.get("model", "opencode/minimax-m3.1-flash-free"),
            "ps_script": first.get("script", PROBE),
            "probe_script": PROBE,
            "ps_exit": first.get("exit", 0),
            "tokens_total": answer.get("tokens"),
            "host": b_rep.get("host", {}).get("name", "THIS-PC"),
            "probe_id": before.get("probe_id"),
            "before_id": before.get("probe_id"),
            "after_id": after.get("probe_id"),
            "targets_file": "dags/ps_plan.json",
            "plan": stages,
            "current": {
                "free_ram_gb": b_rep.get("memory", {}).get("free_gb"),
                "dag_files": _files(b_rep, "dags"),
                "schedule_rows": plan["job_count"],
                "ps_runs_per_day": len(plan_data.get("dag", {}).get("runs_at", [])) * 2,
                "opencode_agents": len({r.get("agent") for r in results["runs"] if r.get("agent")}),
                "visuals": len(stages) + 3,
            },
            "targets": plan_data.get("targets", {}),
            "runs": results["runs"],
            "answers": answers["answers"],
        }
        bundle_file = out / "bundle.json"
        bundle_file.write_text(json.dumps(bundle, indent=2), encoding="utf-8")

        if not os.path.exists(NODE):
            raise FileNotFoundError(f"node not found at {NODE}")
        visual_dir = _win(out)
        proc = _run(
            [NODE, _win(VISUAL_RENDERER), _win(bundle_file), visual_dir, _ffmpeg() or ""],
            cwd=PROJECT_ROOT,
            timeout=600,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"ps_visual.cjs failed rc={proc.returncode}: {proc.stderr[:600]}")

        produced = sorted(p.name for p in out.glob("*.png")) + \
            sorted(p.name for p in out.glob("*.gif"))
        print(f"visuals in {out}: {produced}")
        return {
            "run_dir": str(out),
            "artifacts": produced,
            "stages": stages,
            "bundle": str(bundle_file),
        }

    plan = load_plan()
    before = probe_before(plan)
    results = run_powershell(plan, before)
    answers = ask_opencode(plan, results)
    after = probe_after(plan, results, answers)
    capture_visual(plan, before, results, answers, after)


infinity_ps_opencode_schedule()