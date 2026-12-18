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

import base64
import datetime as dt
import json
import os
import subprocess
import sys
import time
import urllib.request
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
# Proved through the gateway on 2026-10-24 with a "Reply with exactly: OK"
# prompt against POST /api/session + /prompt: these three came back with
# finish=stop in about 4s. space-bunny-free and minimax-m3.1-flash-free are
# gone from the gateway model list (37 entries, measured), and minimax-m3
# answers HTTP 402 provider.quota "Insufficient account funds", so it is
# deliberately NOT on this list. iceman-free was added on 2026-11-10 for the
# same reason: crouton-alpha-free had stopped answering (no reply in 55s).
#
# This set is a SEED, not the gate. It used to be the gate, and that made the
# DAG fail the same way every day: ps_schedule.json moved to iceman-free, the
# list here did not, and every 30-minute run died with "unproven model(s)".
# The repair was a hand-edit to this file -- and this file is under git, so a
# checkout restored the old list (measured 2026-11-11 16:05, seven DAG files
# rewritten at once) and the failure came straight back at 16:30. The repair
# method has to change, not be repeated: the gateway itself knows which
# models it serves right now, so the gate asks the gateway (see
# _live_gateway_models) and only falls back to this seed when the gateway
# cannot be asked at all.
PROVEN_MODELS = {
    ("opencode", "mimo-v2.6-flash-free"),
    ("opencode", "deepseek-v4.1-flash-free"),
    ("opencode", "glm-5.3-flash-free"),
    ("opencode", "iceman-free"),
}

# What a row falls back to when neither the row nor the schedule defaults name
# a model. One of the proved free models above.
DEFAULT_MODEL = "opencode/mimo-v2.6-flash-free"


def _now() -> dt.datetime:
    return dt.datetime.now(TZ)


def _stamp(moment: dt.datetime) -> str:
    return moment.astimezone(TZ).isoformat(timespec="seconds")


def _win(path: Path) -> str:
    """A WSL path as a Windows exe sees it: /mnt/<drive>/... -> <drive>:\\...

    Only /mnt/c/ used to be translated, so an /mnt/f/ argument reached pwsh.exe
    unchanged and Windows resolved it as <cwd-drive>:\\mnt\\f\\... (measured
    2026-12-18: probe_before.json written under F:\\mnt\\f\\ while Python read
    F:\\Users\\...). Any drive is now handled.
    """
    text = str(path)
    if len(text) > 6 and text[:5] == "/mnt/" and text[6] == "/" and text[5].isalpha():
        return text[5].upper() + ":" + text[6:].replace("/", "\\")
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
        job["model"] = row.get("model", defaults.get("model", DEFAULT_MODEL))
        job["provider"] = row.get("provider", defaults.get("provider", "opencode"))
        job["scheduled_at"] = _stamp(when)
        due.append(job)
    due.sort(key=lambda j: j["scheduled_at"], reverse=True)
    print(f"{len(due)} job(s) due at {_stamp(now)}")
    return due



# The gateway put every route under /api and behind HTTP Basic on 2026-10-24
# (measured: POST /session answers 405 because the SPA owns that path now,
# /api/session answers 401 without credentials). The password is read here,
# never logged.
#
# Ordered by how likely each source is to be CURRENT, not by age of the file:
#   - the managed service (`opencode serve --service`) writes port + a freshly
#     generated password to its own registration JSON on every boot, and that is
#     the credential the running gateway on 4096 actually accepts (measured
#     2026-12-18: service.json -> HTTP 200, both guard .pw files -> 401);
#   - the guard's .current/.pw copies are kept as fallbacks because other
#     consumers on this box read them, but they only change when the guard
#     restarts and go stale when the managed service does;
#   - ProgramData is last and is usually unreadable here: it is ACL-locked to
#     the installing owner, which is why this DAG used to fail outright.
# Both shapes are understood: a plain-text .pw file, or a JSON file carrying
# `password` (and, when present, a `url` whose port must match ours -- a
# password for a different port is a 401, not an answer).
GATEWAY_BASE = "http://127.0.0.1:4096/api"
GATEWAY_USER = "opencode"
GATEWAY_PORT = 4096
GATEWAY_TOKEN_FILES = (
    Path("/mnt/c/Users/This-Project/.local/state/opencode/service.json"),
    Path("/mnt/f/Users/User/.local/state/opencode/service.json"),
    Path("/mnt/f/Users/User/airflow_migration_project/data/opencode-gateway.current"),
    Path("/mnt/f/Users/User/airflow_migration_project/data/opencode-gateway.pw"),
    Path("/mnt/f/ProgramData/whatisthis/opencode-gateway.pw"),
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
    """The (provider, model id) pairs the gateway is serving right now.

    Asked instead of trusting a list kept in this file. The gateway answers
    GET /api/model with the models it currently offers, and it is the same
    gateway this DAG already talks to, so the question needs no new credential.
    Returns None when the gateway could not be asked -- the caller then uses
    the seed list instead of failing on a transport problem.
    """
    try:
        data = _gateway_call("/model", timeout=20).get("data") or []
    except Exception as exc:  # transport, auth, gateway down: not our verdict
        print(f"gateway model list unavailable ({exc}); falling back to the seed list")
        return None
    out: set[tuple[str, str]] = set()
    for item in data:
        provider = str(item.get("providerID") or "").strip()
        model_id = str(item.get("id") or "").strip()
        if provider and model_id:
            out.add((provider, model_id))
    return out or None


# The models the DAG tries, in order, when a row names none that answers.
#
# Measured 2026-11-11 13:00Z: every free model on the account answered
# "provider.free-limit: Free usage limit reached" and every paid one answered
# "provider.quota: Insufficient balance", so ask_opencode raised and the run
# was lost -- although run_powershell had already done the work and the
# schedule table was the only thing missing. A quota wall on the provider side
# is not a fault in this DAG, so it must not take the run down.
#
# The chain is the list of models that have answered through this gateway, so
# a row whose own model is blocked still gets an answer from another one.
FALLBACK_MODELS = (
    "opencode/iceman-free",
    "opencode/mimo-v2.6-flash-free",
    "opencode/deepseek-v4.1-flash-free",
    "opencode/glm-5.3-flash-free",
    "opencode/minimax-m3.1-flash-free",
)

# Words the provider uses when it refuses for a reason that is not ours.
_PROVIDER_BLOCK = (
    "free-limit",
    "free usage limit",
    "insufficient balance",
    "provider.quota",
    "rate limit",
    "too many requests",
    "quota exceeded",
)


def _is_provider_block(text: str) -> bool:
    """True when the refusal came from the provider's quota, not from us."""
    low = str(text or "").lower()
    return any(word in low for word in _PROVIDER_BLOCK)


def _send_message(session: str, row: dict, prompt: str, timeout: int = 180) -> dict:
    """Ask one question and wait for the finished answer.

    The route set changed with the API version: agent and model are set on the
    session, the question goes to /prompt, and the answer streams back through
    GET /message, so this polls until the assistant message carries a finish
    reason instead of reading one response body. Raises with the reason the
    model itself gave when it finishes as an error.
    """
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
            continue  # still streaming, or the gateway is retrying the provider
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
        # The gate is the gateway's own model list, not a list in this file.
        # A static list in a git-tracked file is what made this DAG fail the
        # same way every day (2026-11-10: the schedule moved to iceman-free;
        # 2026-11-11 16:05: a checkout restored the old list and the 16:30 run
        # died again with "unproven model(s)"). Asking the gateway means the
        # gate follows the models that exist instead of a note that rots.
        live = _live_gateway_models()
        allowed = live if live else PROVEN_MODELS
        source = "gateway" if live else "seed list (gateway unreachable)"
        bad = [f"{j['id']}={j['provider']}/{j['model']}" for j in jobs
               if (j["provider"], j["model"].split("/", 1)[-1]) not in allowed]
        if bad:
            raise ValueError("model(s) not served by the gateway: " + ", ".join(bad)
                             + f"  allowed ({source}): {sorted(allowed)}")
        return {"run_id": _now().strftime("%Y%m%dT%H%M%S"),
                "jobs": jobs, "job_count": len(jobs),
                "model_source": source}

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
            # Nothing enabled is due is a normal outcome, not a failure: most
            # half-hour slots have no job. Raising here is what failed the run
            # on every empty hour, so the table just records that nothing ran.
            return {"runs": [], "note": "no due jobs: nothing enabled for this hour"}
        return {"runs": rows}

    @task
    def ask_opencode(plan: dict, results: dict) -> dict:
        """Hand each result to the local opencode gateway with the row's agent.

        The answer used to come straight back from one POST; the gateway now
        streams it, so _send_message waits for the assistant message to finish.
        """
        if not results["runs"]:
            return {"answers": [], "note": "nothing ran, so nothing to ask"}
        answers = []
        for row in results["runs"]:
            prompt = (
                f"A scheduled job ran on this Ubuntu box.\n"
                f"job id: {row['id']}\nscript: {row.get('script')}\n"
                f"exit code: {row['exit']}\noutput tail:\n{row.get('output', '')}\n\n"
                f"Answer in at most three lines: did it do what its label claims, "
                f"and what is the one thing to look at next."
            )
            started = time.monotonic()
            # The row's own model first, then the fallback chain. The chain is
            # only walked when the provider refused the first model, so a
            # healthy row still uses the model the schedule asked for.
            wanted = [str(row.get("model") or DEFAULT_MODEL)]
            for m in FALLBACK_MODELS:
                if m not in wanted:
                    wanted.append(m)
            last = ""
            answered = False
            for model in wanted:
                try:
                    session = _create_session(f"ubuntu-{row['id']}-{plan['run_id']}")
                    answer = _send_message(session, dict(row, model=model), prompt)
                    answered = True
                    break
                except Exception as exc:  # noqa: BLE001 - one row must not kill the rest
                    last = f"{type(exc).__name__}: {exc}"
                    if not _is_provider_block(last):
                        break        # not a quota wall: another model will not help
                    print(f"{row['id']}: {model} refused ({last[:90]}) -- trying the next model")
            if not answered:
                answers.append({"id": row["id"], "ok": False,
                                "error": last[:200]})
                continue
            answers.append({"id": row["id"], "ok": True,
                            "agent": answer["agent"], "model": answer["model"],
                            "session": session, "tokens": answer["tokens"],
                            "ms": int((time.monotonic() - started) * 1000),
                            "error": None, "text": answer["text"][:600]})
            print(f"{row['id']}: agent={answer['agent']} model={answer['model']} "
                  f"tokens={answer['tokens']} text={answer['text'][:80]!r}")
        if not any(a.get("ok") for a in answers):
            # Every model was refused. When the reason is the provider's quota
            # the run is not broken -- the scheduled jobs already ran and their
            # table is the deliverable. Raising here threw away that work
            # (measured 2026-11-11 13:00Z: the run went red and the table
            # was never written). So the wall is recorded and the run
            # continues; a real fault still raises.
            reasons = " | ".join(str(a.get("error")) for a in answers)
            if _is_provider_block(reasons):
                print(f"no model answered, but the provider refused for quota: {reasons[:200]}")
                return {"answers": answers, "degraded": "provider_quota"}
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
        if answers.get("degraded"):
            table["degraded"] = answers["degraded"]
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