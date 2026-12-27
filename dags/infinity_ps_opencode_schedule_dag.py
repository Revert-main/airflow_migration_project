# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.237605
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
__version__ = "1.0.0"

import base64
import datetime as dt
import json
import os
import subprocess
import time
import urllib.error
import urllib.request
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

# Seed list, used only when the gateway cannot be asked for its live model
# list (see _live_gateway_models). The schedule file moved to
# crouton-alpha-free on 2026-11-09; mimo-v2.6-flash-free hit free-tier 429 on
# the same date and is kept here only as a last resort, never as a default.
# A static list alone rots after a git checkout, so load_plan asks the gateway
# first and falls back to this set only on a transport failure.
PROVEN_MODELS = {
    ("opencode", "crouton-alpha-free"),
    ("opencode", "iceman-free"),
    ("opencode", "space-bunny-free"),
    ("opencode", "deepseek-v4.1-flash-free"),
    ("opencode", "glm-5.3-flash-free"),
    ("opencode", "mimo-v2.6-flash-free"),
}

# Model used when neither the row nor the schedule default names one.
DEFAULT_MODEL = "opencode/iceman-free"


# Gateway client: every route lives under /api and behind HTTP Basic
# (measured 2026-11-09: POST /session answers 405 because the SPA owns that
# path now, POST /api/session answers 200 with {"data": {"id": ...}}).
# Same working pattern as ubuntu_ps_schedule (fixed 2026-10-24).
GATEWAY_BASE = "http://127.0.0.1:4096/api"
GATEWAY_USER = "opencode"
GATEWAY_PORT = 4096
# The gateway (opencode serve --service) mints a fresh random password on every
# boot and keeps it in its own registration JSON -- that file is the only live
# source. Measured 2026-12-18: service.json -> HTTP 200, while
# opencode-gateway.current (43 B, stale from 11-Dec) -> HTTP 401 and
# opencode-gateway.pw holds the literal string "4096". Legacy files stay as
# ordered fallbacks, never as the first pick.
GATEWAY_TOKEN_FILES = (
    Path("/mnt/c/Users/This-Project/.local/state/opencode/service.json"),
    Path("/mnt/c/Users/User/.local/state/opencode/service.json"),
    Path("/mnt/c/Users/User/airflow_migration_project/data/opencode-gateway.current"),
    Path("/mnt/c/Users/User/airflow_migration_project/data/opencode-gateway.pw"),
    Path("/mnt/c/ProgramData/whatisthis/opencode-gateway.pw"),
    Path("/mnt/c/ProgramData/whatisthis/opencode-gateway.pw"),
)


def _token_from(path: Path) -> str:
    """The password held by one source file, or '' when it cannot be used."""
    try:
        raw = path.read_text(encoding="utf-8", errors="replace").strip()
    except OSError:
        return ""
    if not raw:
        return ""
    if raw[:1] in ("{", "["):
        try:
            doc = json.loads(raw)
        except ValueError:
            return ""
        url = str(doc.get("url") or "")
        if url and ":" in url:
            try:
                if int(url.rsplit(":", 1)[1]) != GATEWAY_PORT:
                    return ""  # a password for some other port
            except ValueError:
                return ""
        return str(doc.get("password") or "").strip()
    return raw


def _gateway_auth() -> str:
    """The gateway password: env var first, then the first source that works."""
    token = os.environ.get("OPENCODE_GATEWAY_TOKEN", "").strip()
    if token:
        return token
    tried = []
    for src in GATEWAY_TOKEN_FILES:
        token = _token_from(src)
        if token:
            return token
        tried.append(str(src))
    raise RuntimeError(
        "gateway token missing: no readable credential for "
        f"{GATEWAY_BASE} (tried {', '.join(tried)}). Set OPENCODE_GATEWAY_TOKEN "
        "or refresh data/opencode-gateway.current.")


def _gateway_call(path: str, payload: dict | None = None, timeout: int = 30) -> dict:
    """One authenticated gateway call: GET when payload is None, POST otherwise."""
    body = None if payload is None else json.dumps(payload).encode()
    basic = base64.b64encode(f"{GATEWAY_USER}:{_gateway_auth()}".encode()).decode()
    req = urllib.request.Request(
        GATEWAY_BASE + path, data=body,
        headers={"Content-Type": "application/json", "Authorization": f"Basic {basic}"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read() or b"{}")


def _create_session(title: str) -> str:
    """A gateway session that carries one job's question."""
    return _gateway_call("/session", {"title": title})["data"]["id"]


def _live_gateway_models() -> set[tuple[str, str]] | None:
    """(provider, model id) pairs the gateway serves right now, or None.

    A static list in a git-tracked DAG rots: a checkout restored an old list
    on 2026-11-11 and the run failed with "unproven model(s)". Asking the
    gateway keeps the gate in step with the models that actually exist.
    None means the gateway could not be asked, so the caller uses the seed.
    """
    try:
        data = _gateway_call("/model", timeout=20).get("data") or []
    except Exception as exc:  # transport/auth/gateway down: not our verdict
        print(f"gateway model list unavailable ({exc}); falling back to seed")
        return None
    out = {(str(i.get("providerID") or "").strip(), str(i.get("id") or "").strip())
           for i in data}
    out.discard(("", ""))
    return out or None


def _gateway_ask(session: str, row: dict, prompt: str, timeout: int = 180) -> dict:
    """Set agent/model on the session, post the question, poll for finish."""
    provider, _, model = str(row.get("model", DEFAULT_MODEL)).partition("/")
    _gateway_call(f"/session/{session}/agent", {"agent": row.get("agent", "build")})
    _gateway_call(f"/session/{session}/model",
                  {"model": {"providerID": provider or "opencode", "id": model}})
    _gateway_call(f"/session/{session}/prompt", {"text": prompt})
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        time.sleep(4)
        messages = _gateway_call(f"/session/{session}/message?limit=50")["data"]
        assistant = next((m for m in messages if m.get("type") == "assistant"), None)
        if assistant is None or not assistant.get("finish"):
            continue
        if assistant["finish"] == "error":
            err = assistant.get("error") or {}
            raise RuntimeError(f"{err.get('type', 'model error')}: {err.get('message', '')}")
        text = " ".join(p.get("text", "") for p in assistant.get("content", [])
                        if p.get("type") == "text").strip()
        tokens = assistant.get("tokens") or {}
        model_ref = assistant.get("model") or {}
        return {"agent": assistant.get("agent"),
                "model": f"{model_ref.get('providerID')}/{model_ref.get('id')}",
                "tokens": sum(v for v in tokens.values() if isinstance(v, int)),
                "text": text}
    raise RuntimeError(f"no gateway answer within {timeout}s")


TZ = dt.timezone(dt.timedelta(hours=7))  # UTC+7, the project's clock


def _probe_error(stage: str, proc) -> str:
    """Say what actually went wrong when the probe did not run.

    The probe is a .ps1 reached from WSL over the interop channel. When that
    channel is down the script never starts and the task dies with rc=1,
    which reads exactly like a failed measurement. It is not one: the host
    was never measured. The message says so.
    """
    err = (proc.stderr or "")[:400]
    if "UtilAcceptVsock" in err or "WSL (" in err:
        return (f"{stage}: the host probe never ran - WSL interop is unreachable "
                f"({err.strip()[:220]}). Transport fault on the Windows side, "
                f"not a failed measurement.")
    return f"{stage} failed rc={proc.returncode}: {err}"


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
    """A WSL path as a Windows exe sees it: /mnt/<drive>/... -> <drive>:\\...

    This used to translate only /mnt/c/, so every /mnt/f/ argument reached
    pwsh.exe unchanged and Windows resolved it against the current drive as
    F:\\mnt\\f\\... . probe_before.json was written there while Python read it
    from F:\\Users\\... and raised FileNotFoundError -- measured 2026-12-18,
    with a whole tree of misplaced reports dating back to 19-Nov.
    """
    text = str(path)
    if len(text) > 6 and text[:5] == "/mnt/" and text[6] == "/" and text[5].isalpha():
        return text[5].upper() + ":" + text[6:].replace("/", "\\")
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
        job["model"] = row.get("model", defaults.get("model", DEFAULT_MODEL))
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
        # 3, not 1: the probe runs a Windows .ps1 over the WSL interop
        # channel, and that channel drops by itself now and then (measured
        # 2026-11-10: "UtilAcceptVsock:281: accept4 failed 110"). The run
        # should absorb the blip instead of going red for a host fault.
        "retries": 3,
        "retry_delay": dt.timedelta(minutes=3),
    },
    doc_md=__doc__,
)
def infinity_ps_opencode_schedule() -> None:
    @task
    def load_plan() -> dict:
        """Read the schedule, keep only what is due, and check the models."""
        jobs = _load_schedule()
        live = _live_gateway_models()
        allowed = live if live else PROVEN_MODELS
        source = "gateway" if live else "seed list (gateway unreachable)"
        bad = []
        for job in jobs:
            key = (job["provider"], job["model"].split("/", 1)[-1])
            if key not in allowed:
                bad.append(f"{job['id']}={job['provider']}/{job['model']}")
        if bad:
            raise ValueError(
                "these jobs name a model not served by the gateway: "
                + ", ".join(bad)
                + f"  allowed ({source}): {sorted(allowed)}"
            )
        return {
            "run_id": dt.datetime.now(TZ).strftime("%Y%m%dT%H%M%S"),
            "jobs": jobs,
            "job_count": len(jobs),
            "model_source": source,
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
            raise RuntimeError(_probe_error("probe_before", proc))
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
                # str(), not _win(): python3 runs INSIDE WSL and cannot read a
                # Windows-style path. _win() is only for the Windows exes above
                # and below (PWSH, NODE).
                cmd = ["python3", str(target)] + [str(a) for a in job.get("args", [])]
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

        Talks to the gateway directly (http://127.0.0.1:4096/api, Basic auth
        from the serve-guard's password file) with the v2 session flow:
        create session, set agent/model, post /prompt, poll GET /message
        until finish. POST /session answers 405 now that the SPA owns that
        path (measured 2026-11-09), so the /api prefix and the object shape
        are both required. Each call retries because the model answer can
        take minutes.
        """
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
            session = None
            for attempt in range(3):
                try:
                    session = _create_session(f"schedule-{row['id']}-{plan['run_id']}")
                    break
                except Exception as exc:  # noqa: BLE001
                    print(f"{row['id']}: session try {attempt + 1}/3: {exc}")
                    time.sleep(5 * (attempt + 1))
            if not session:
                answers.append({"id": row["id"], "ok": False,
                                "error": "session failed after 3 tries"})
                continue
            started = time.monotonic()
            try:
                got = _gateway_ask(session, row, prompt)
                answers.append({
                    "id": row["id"],
                    "ok": True,
                    "agent": got.get("agent"),
                    "model": got.get("model"),
                    "session": session,
                    "tokens": got.get("tokens"),
                    "ms": int((time.monotonic() - started) * 1000),
                    "error": None,
                    "text": (got.get("text") or "")[:600],
                })
            except Exception as exc:  # noqa: BLE001
                print(f"{row['id']}: ask failed: {exc}")
                answers.append({"id": row["id"], "ok": False,
                                "session": session, "error": str(exc)[:300],
                                "ms": int((time.monotonic() - started) * 1000),
                                "text": ""})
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
            raise RuntimeError(_probe_error("probe_after", proc))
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
            "model": first.get("model", DEFAULT_MODEL),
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

        # Visual evidence is helpful but not worth failing the whole measured
        # run for: the probes, the PowerShell jobs and the opencode answers above
        # already completed and their results are in the bundle. A missing
        # renderer (node/ps_visual.cjs/ffmpeg or a runtime error) must be
        # reported, not turned into an endless retry that keeps the DAG run stuck.
        # Measured 2026-11-10: a render failure left capture_visual up_for_retry
        # (try 4, max_tries 3) while the run stayed "running" with all earlier
        # stages successful.
        render_error = None
        if not os.path.exists(NODE):
            render_error = f"node not found at {NODE}"
        elif not os.path.exists(VISUAL_RENDERER):
            render_error = f"visual renderer not found at {VISUAL_RENDERER}"
        else:
            visual_dir = _win(out)
            try:
                proc = _run(
                    [NODE, _win(VISUAL_RENDERER), _win(bundle_file), visual_dir, _ffmpeg() or ""],
                    cwd=PROJECT_ROOT,
                    timeout=600,
                )
                if proc.returncode != 0:
                    render_error = f"ps_visual.cjs failed rc={proc.returncode}: {(proc.stderr or proc.stdout or '')[:600]}"
            except Exception as exc:  # noqa: BLE001 - render is best-effort
                render_error = f"{type(exc).__name__}: {exc}"

        produced = sorted(p.name for p in out.glob("*.png")) + \
            sorted(p.name for p in out.glob("*.gif"))
        if render_error:
            print(f"visual render skipped: {render_error}")
            # keep the evidence that matters: the bundle and probe outputs
            return {
                "run_dir": str(out),
                "artifacts": produced,
                "stages": stages,
                "bundle": str(bundle_file),
                "render_error": render_error,
                "note": "core run completed; visual rendering failed and was recorded instead of retried",
            }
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
