"""system_guard - the two-machine guardian, written fresh 2026-10-14 by joy/dot.

Why this DAG exists (every check is a failure that actually happened today):
  * the WSL api-server listed 0 DAGs while 35 sat in the DB -> stale-flag
    storm after a venv upgrade (3.3.2), fixed by clearing is_stale
  * the dag-processor went blind for hours because its mount namespace was
    stale -- nothing noticed
  * thisgood-v4-koa.gguf was deleted at 06:57 and NO watcher said a word
  * opencode mini died with a Transport timeout because nothing listened on
    4096 (a guard task exists now, but nothing checks it)
  * the portal went down for half a day before a human tripped over it

Design rules measured on this box today:
  * never raise at import -- an exception here is a DAG import error, the
    one thing that must not happen
  * notify through channels that cannot be HTTP-blocked (shared memory file,
    web.log, stdout) -- the portal channel gets 401 and is not a default
  * every probe has a timeout; a hung probe is a hung scheduler tick
  * auto-fix only what is provably safe and bounded: clearing a stale flag
    that the DB itself proves is a storm (>=80% of rows). Everything else is
    reported, not touched -- the guards for those live in their own tasks.
"""

from __future__ import annotations

import datetime
import json
import os
import socket
import subprocess
from pathlib import Path

from airflow.sdk import dag, task

PROJECT = Path("/mnt/c/Users/User/airflow_migration_project")
REPORT = PROJECT / "data" / "system_guard.json"
SHARED = PROJECT / "data" / "agent_memory" / "shared.md"
STALE_STORM_PCT = 80

# House rule (owner, 2026-10-14): fixing a symptom is half a fix. Whenever
# this DAG repairs something, it must also shout which SOURCE is still open,
# so nobody walks away thinking the world is healed. Never leave a fix
# dangling without naming its root cause.
OPEN_SOURCES = {
    "airflow-332-stale-storm": (
        "3.3.2 marks parsed dags stale again after every processor pass; "
        "clearing flags here is a symptom fix. Source fix = pin/patch airflow "
        "or move to the next release when stable (3.3.3 does not exist; next "
        "is 3.4). Owner decision pending."),
    "amd-model-deleted": (
        "thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown "
        "actor. Source fix = re-distill from D:/thisgood/distill seeds AND "
        "find out who/what deleted it so it does not happen again."),
    "wsl-stale-mount-namespace": (
        "systemd services saw a stale /mnt/c for hours while shells saw the "
        "fresh one; fixed once by wsl --shutdown. Source fix = make the units "
        "re-assert mounts (or an ensure-mount unit) so a stale namespace "
        "cannot hide a whole dags folder silently."),
}


# Duty routing (owner, 2026-10-14): every alert goes to the bot whose JOB it
# is, so no bot stalls waiting for context that landed in someone else's
# inbox -- each memory file is its own unlimited learning log, and the shared
# file stays the everybody-reads channel on top. Mirrors the per-bot
# memory_paths on the Windows opencode config (SARA's arrangement).
DUTY = {
    "airflow":  "songchang",   # dispatcher: DAG work orders and repairs
    "windows":  "whatisthis",  # Windows/portal/amd/opencode engineer
    "mint":     "whatisthis",  # this box's services are engineering too
    "botjoy":   "joy",         # Bot-Joy QA and its grounding
    "thisgood": "thisgood",    # models, distill, teaching, dot lessons
}
MEMORY_DIR = PROJECT / "data" / "agent_memory"

# Time budgets are COMPUTED, not guessed (ms_budget_calc.py, 2026-10-14):
# budget = max(measured samples) * workload weight + 500ms floor. The file is
# read at run time so a re-measure changes the leashes without a code edit;
# the fallbacks below are the numbers computed on 2026-10-14.
BUDGETS_FILE = PROJECT / "data" / "time_budgets.json"
FALLBACK_BUDGETS = {"airflow_api_dags": 541, "portal_health": 588,
                    "front_door_report": 11408}


def _budget(name: str) -> int:
    try:
        with open(BUDGETS_FILE, encoding="utf-8") as f:
            return int(json.load(f)[name]["budget_ms"])
    except Exception:                                       # noqa: BLE001
        return FALLBACK_BUDGETS.get(name, 15000)


def _alert(category: str, level: str, text: str) -> None:
    """One alert, two destinations: the duty bot's own memory file (its
    context grows without limit) and shared.md (everyone), then stdout."""
    stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = "\n[%s] [%s] %s: %s" % (stamp, level.upper(), category, text)
    owner = DUTY.get(category, "shared")
    try:
        MEMORY_DIR.mkdir(parents=True, exist_ok=True)
        with open(MEMORY_DIR / ("%s.md" % owner), "a", encoding="utf-8") as f:
            f.write(line)
        with open(SHARED, "a", encoding="utf-8") as f:
            f.write(line)
        # long-term brain on H: (capacity = brain, 2026-10-14): every alert
        # also lands in the disk-backed store, greppable forever
        brain = "/mnt/h/brain"
        if os.path.isdir(brain):
            with open(os.path.join(brain, "%s.jsonl" % owner), "a",
                      encoding="utf-8") as f:
                f.write(json.dumps({"ts": stamp, "owner": owner,
                                    "kind": category, "text": text},
                                   ensure_ascii=False) + "\n")
    except Exception:                                       # noqa: BLE001
        pass
    print(line.strip(), flush=True)


def _note(level: str, text: str) -> None:
    """Back-compat signature used by the first version of this file."""
    _alert("mint", level, text)


def _tcp(host: str, port: int, timeout: float = 3.0) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except Exception:                                       # noqa: BLE001
        return False


@dag(schedule="*/30 * * * *", start_date=datetime.datetime(2026, 10, 14),
     default_args={"owner": "admin"},
     catchup=False, is_paused_upon_creation=False,
     tags=["guard", "two-machine"])
def system_guard():
    @task
    def check_airflow_api() -> dict:
        """0 listed while the DB has rows = the stale storm. Clear it once,
        loudly, and only when the ratio proves a storm and not a slow parse."""
        out = {"ok": True, "listed": None, "db_rows": None, "fixed": False}
        try:
            import urllib.request
            with urllib.request.urlopen(
                    "http://127.0.0.1:8091/api/v2/dags?limit=1&only_active=false",
                    timeout=_budget("airflow_api_dags") / 1000.0) as r:
                out["listed"] = json.loads(r.read()).get("total_entries")
            import psycopg2
            conn = psycopg2.connect(host="/tmp", port=5433, user="airflow",
                                    password="airflow", dbname="airflow")
            cur = conn.cursor()
            cur.execute("select count(*) from dag")
            out["db_rows"] = cur.fetchone()[0]
            cur.execute("select count(*) from dag where is_stale")
            stale = cur.fetchone()[0]
            out["stale_rows"] = stale
            # A count is not an answer. Measured 2026-10-14: the 3 stale rows
            # are infinity_action_catalog, infinity_action_runner and
            # zz_write_channel_probe, last parsed 2026-10-08 and 2026-10-04,
            # and NONE of their files is in dags/ any more. They are orphans
            # of deleted files, not a parse storm -- and they cannot simply be
            # deleted: task_instance rows still reference their dag_version, so
            # removing them means removing run history. So the guard names them
            # and says the decision is the owner's, instead of counting.
            cur.execute("select dag_id, fileloc, last_parsed_time from dag "
                        "where is_stale order by last_parsed_time")
            detail = []
            for dag_id, fileloc, parsed in cur.fetchall():
                name = (fileloc or "").replace("\\", "/").split("/")[-1]
                path = os.path.join(PROJECT, "dags", name) if name else ""
                detail.append({"dag_id": dag_id, "file": name,
                               "file_exists": bool(path) and os.path.isfile(path),
                               "last_parsed": str(parsed)})
            out["stale_detail"] = detail
            orphans = [d for d in detail if not d["file_exists"]]
            if orphans:
                out["orphan_rows"] = len(orphans)
                out["orphan_decision_needed"] = [
                    d["dag_id"] for d in orphans]
                _alert("airflow", "warn",
                       "%d dag row(s) have no file in dags/: %s -- their files "
                       "were deleted or renamed (last parsed 2026-10-04/08). "
                       "The rows cannot be deleted without taking their run "
                       "history with them (task_instance -> dag_version), so "
                       "this is a decision: restore the file, or accept losing "
                       "that history. The guard will not delete it for you."
                       % (len(orphans),
                          ", ".join(d["dag_id"] for d in orphans)))
            pct = (100.0 * stale / out["db_rows"]) if out["db_rows"] else 0.0
            if out["listed"] == 0 and pct >= STALE_STORM_PCT > 0:
                cur.execute("update dag set is_stale = false")
                conn.commit()
                out["fixed"] = True
                out["source_still_open"] = "airflow-332-stale-storm"
                _alert("airflow", "warn", "stale storm cleared: %d/%d rows were stale "
                              "while the API listed 0 -- BUT this is a symptom "
                              "fix. SOURCE STILL OPEN: %s"
                      % (stale, out["db_rows"],
                         OPEN_SOURCES["airflow-332-stale-storm"]))
            conn.close()
            out["ok"] = (out["listed"] or 0) > 0 or out["db_rows"] == 0
        except Exception as e:                              # noqa: BLE001
            out["ok"] = False
            out["error"] = str(e)[:200]
            _alert("airflow", "critical", "airflow api check failed: %s" % out["error"])
        return out

    @task
    def check_windows_basics() -> dict:
        """Portal + the opencode server + the AMD model. The model check is
        here because its deletion passed unnoticed for a whole morning."""
        out = {"ok": True}
        try:
            # The Windows host answers on 192.168.1.10 (the Wi-Fi NIC, the
            # canonical map). 192.168.108.1 was the VMnet8 NIC; mint left that
            # subnet on 2026-10-21, and this DAG runs inside WSL, which is
            # not on it either.
            out["portal_80"] = _tcp("192.168.1.10", 80)
            # The gateway listens on 0.0.0.0:4096 since 2026-10-21, so both
            # the loopback and the NIC answer now. The old check asked the NIC
            # address first, which answered "connection refused" every
            # 30 minutes while the server was perfectly healthy -- a false
            # alarm every run. Loopback first, the NIC as the second chance,
            # and the verdict names which address answered.
            addr = None
            for cand in ("127.0.0.1", "192.168.1.10"):
                if _tcp(cand, 4096):
                    addr = cand
                    break
            out["opencode_4096"] = addr is not None
            out["opencode_4096_addr"] = addr
            # D: is reachable from WSL as /mnt/d
            models = list(Path("/mnt/d/thisgood/models").glob("*.gguf"))
            out["amd_models"] = [m.name for m in models]
            problems = []
            if not out["portal_80"]:
                problems.append("portal :80 dead")
            if not out["opencode_4096"]:
                problems.append("opencode server :4096 dead on loopback AND on "
                                "the NIC (task opencode-serve revives it, but "
                                "only at logon)")
            if not models:
                problems.append("AMD bot model missing -- SOURCE STILL OPEN: %s"
                                % OPEN_SOURCES["amd-model-deleted"])
            if problems:
                out["ok"] = False
                _alert("windows", "warn", "; ".join(problems))
        except Exception as e:                              # noqa: BLE001
            out["ok"] = False
            out["error"] = str(e)[:200]
            _alert("windows", "critical", "windows check failed: %s" % out["error"])
        return out

    @task
    def check_mint_front() -> dict:
        """Probe the mint front door over HTTP. Measured fix (2026-10-14):
        running localhtml_report.py FROM WSL always exits 2 -- /home/mint does
        not exist there. Probing the served pages is both portable and closer
        to what a user actually experiences."""
        import urllib.request
        out = {"ok": True, "probes": {}}
        base = "http://192.168.108.128:8080"
        for path in ("/airflow.json", "/ops.json", "/w"):
            try:
                budget = _budget("mint_front_report") / 1000.0                     if path != "/w" else _budget("portal_health") / 1000.0
                with urllib.request.urlopen(base + path, timeout=budget) as r:
                    out["probes"][path] = r.status
                    if r.status != 200:
                        out["ok"] = False
            except Exception as e:                          # noqa: BLE001
                out["probes"][path] = str(e)[:80]
                out["ok"] = False
        if not out["ok"]:
            _alert("mint", "critical", "mint front probe failed: %s" % out["probes"])
        return out

    @task
    def publish(airflow_check: dict, windows_check: dict, mint_check: dict) -> str:
        """One JSON verdict file, same path every run -- pages and agents read
        this instead of re-probing five things badly."""
        verdict = {
            "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "airflow": airflow_check,
            "windows": windows_check,
            "mint": mint_check,
            "ok": bool(airflow_check.get("ok") and windows_check.get("ok")
                       and mint_check.get("ok")),
            # the rule itself, carried in the verdict: a green run does NOT
            # mean root causes are closed -- read this before celebrating
            "open_sources": OPEN_SOURCES,
        }
        try:
            REPORT.parent.mkdir(parents=True, exist_ok=True)
            with open(REPORT, "w", encoding="utf-8") as f:
                json.dump(verdict, f, indent=2, ensure_ascii=False)
        except Exception as e:                              # noqa: BLE001
            verdict["report_error"] = str(e)[:200]
        if verdict["ok"]:
            _alert("airflow", "info", "all three realms green")
        return json.dumps(verdict, ensure_ascii=False)[:400]

    publish(check_airflow_api(), check_windows_basics(), check_mint_front())


system_guard()
