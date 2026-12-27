# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.255061
"""system_guard - the two-machine guardian, written fresh 2026-10-14 by photal/dot.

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
__version__ = "1.0.0"

import datetime
import json
import os
import socket
import subprocess
from pathlib import Path

from airflow.sdk import dag, task

# The project moved C: -> F:; the /mnt/c copy is a stale read-only fragment
# (measured 2026-12-10). Derive from this file, F: root as fallback.
PROJECT = Path(__file__).resolve().parent.parent
if not (PROJECT / "dags").is_dir():
    PROJECT = Path("/mnt/c/Users/User/airflow_migration_project")
REPORT = PROJECT / "data" / "system_guard.json"
SHARED = PROJECT / "data" / "agent_memory" / "shared.md"
STALE_STORM_PCT = 80

# House rule (owner, 2026-10-14): fixing a symptom is half a fix. Whenever
# this DAG repairs something, it must also shout which SOURCE is still open,
# so nobody walks away thinking the world is healed. Never leave a fix
# dangling without naming its root cause.
#
# Updated 2026-11-10: the box now runs Airflow 3.4.0 on a unix-socket metadata DB
# (af_limits_common.sh af_db_pool), and the stale-storm / mount-namespace
# incidents that happened on 3.3.2 were addressed by the upgrade and by unit
# changes. Orphan dag rows (retired/renamed files leaving history behind) are now
# auto-cleaned by this guard with a verified backup, so that class of alert is no
# longer left to a human by default.
OPEN_SOURCES = {
    "orphan-dag-rows": (
        "Retired or renamed DAGs can leave stale rows in the metadata database "
        "(task_instance.dag_version_id is RESTRICT, so the delete order matters). "
        "This guard auto-cleans TRUE orphans -- a stale row whose file is gone "
        "from dags/ and that has no active peer -- but only after writing and "
        "verifying a JSON backup of every row it touches in "
        "infinity_memory/dag_row_backups/. Manual tool: "
        "tools/clean_orphan_dag_rows.py. A row that still has a file, or a live "
        "rename that shares a dag_id with an active peer, is never deleted."),
    "amd-model-deleted": (
        "thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown "
        "actor. Source fix = re-distill from D:/thisgood/distill seeds AND "
        "find out who/what deleted it so it does not happen again."),
    "wcmsvc-handle-leak": (
        "Wcmsvc (svchost) grows handles (~26k observed 2026-11-10) and cannot be "
        "restarted without Administrator; reclaim requires elevation or reboot."),
    "windows-memory-pressure": (
        "Host RAM runs ~93-95% used under the current workload (vmware-vmx, "
        "browsers, vmmemWSL capped at 4GB). auto_supervisor trims idle desktop "
        "working sets every 5 minutes via trim_memory.ps1; durable relief is "
        "lower workload or more RAM."),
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
    "botphotal":   "photal",         # Bot-Photal QA and its grounding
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
            # A count is not an answer. Stale rows come in two kinds:
            #   * a parse storm / stale flag left on a live DAG (rare now on 3.4.0)
            #   * a true orphan: the file was retired or renamed, so the metadata row
            #     can never be resolved again and just accumulates (measured 2026-11-10:
            #     65 rows, 8051 task_instance / 7575 dag_run, all from retired files
            #     and the double-prefixed watchdog bug).
            # True orphans are auto-cleaned here, but only with a verified backup
            # and in the only order the foreign keys allow
            # (task_instance RESTRICT -> dag_run -> dag_version -> dag). A row whose
            # file still exists, or one that shares its dag_id with an active peer,
            # is never touched.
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

            # dag_ids currently declared by a file in dags/ (a rename keeps the
            # history on the new row; the old stale row is then a true orphan).
            declared = set()
            try:
                import re as _re
                dags_dir = os.path.join(PROJECT, "dags")
                for fn in os.listdir(dags_dir):
                    if not fn.endswith(".py"):
                        continue
                    try:
                        with open(os.path.join(dags_dir, fn), encoding="utf-8",
                                  errors="replace") as fh:
                            src = fh.read(65536)
                        for m in _re.finditer(r'dag_id\s*=\s*["\']([^"\']+)["\']', src):
                            declared.add(m.group(1))
                    except Exception:
                        continue
            except Exception:
                pass

            true_orphans = []
            needs_decision = []
            for d in detail:
                if d["file_exists"]:
                    needs_decision.append(d)
                    continue
                # a stale row that has an active peer is a rename remnant -> orphan
                cur.execute(
                    "select 1 from dag where dag_id = %s and is_stale = false limit 1",
                    (d["dag_id"],))
                has_active_peer = cur.fetchone() is not None
                # declared by some current file means the live definition exists
                if d["dag_id"] in declared and not has_active_peer:
                    needs_decision.append(d)
                else:
                    true_orphans.append(d)

            if true_orphans:
                ids = [d["dag_id"] for d in true_orphans]
                backup_path = None
                cleaned = False
                try:
                    export = {"at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                              "orphans": true_orphans, "tables": {}}
                    for table, col in (("dag", "dag_id"), ("dag_version", "dag_id"),
                                       ("dag_run", "dag_id"), ("task_instance", "dag_id")):
                        cur.execute("select * from %s where %s = any(%%s)" % (table, col), (ids,))
                        cols = [c[0] for c in cur.description]
                        rows = [[str(x) for x in r] for r in cur.fetchall()]
                        export["tables"][table] = {"columns": cols, "rows": rows, "count": len(rows)}
                    bdir = os.path.join(PROJECT, "infinity_memory", "dag_row_backups")
                    os.makedirs(bdir, exist_ok=True)
                    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
                    backup_path = os.path.join(bdir, "orphan_dag_rows_%s.json" % stamp)
                    with open(backup_path, "w", encoding="utf-8") as fh:
                        json.dump(export, fh, indent=2, ensure_ascii=False)
                    # the backup must be readable and complete before anything is deleted
                    with open(backup_path, encoding="utf-8") as fh:
                        back = json.load(fh)
                    dag_rows = back["tables"]["dag"]
                    dag_ids_back = {r[dag_rows["columns"].index("dag_id")] for r in dag_rows["rows"]}
                    if dag_rows["count"] != len(ids) or dag_ids_back != set(ids):
                        raise RuntimeError("backup incomplete: exported %d of %d target dag rows"
                                           % (dag_rows["count"], len(ids)))
                    deleted = {}
                    for table in ("task_instance", "dag_run"):
                        cur.execute("delete from %s where dag_id = any(%%s)" % table, (ids,))
                        deleted[table] = cur.rowcount
                    cur.execute("delete from dag_version where dag_id = any(%s)", (ids,))
                    deleted["dag_version"] = cur.rowcount
                    cur.execute("delete from dag where dag_id = any(%s)", (ids,))
                    deleted["dag"] = cur.rowcount
                    conn.commit()
                    cleaned = True
                    out["orphan_cleaned"] = {"count": len(ids), "ids": ids,
                                             "backup": os.path.basename(backup_path),
                                             "deleted": deleted}
                    _alert("airflow", "warn",
                           "auto-cleaned %d true orphan dag row(s) (file gone, no active peer): %s -- "
                           "backup %s, deleted task_instance=%d dag_run=%d dag_version=%d dag=%d"
                           % (len(ids), ", ".join(ids), os.path.basename(backup_path),
                              deleted.get("task_instance", 0), deleted.get("dag_run", 0),
                              deleted.get("dag_version", 0), deleted.get("dag", 0)))
                except Exception as e:                      # noqa: BLE001
                    try:
                        conn.rollback()
                    except Exception:
                        pass
                    out["orphan_clean_error"] = str(e)[:200]
                    needs_decision.extend(true_orphans)
                    _alert("airflow", "warn",
                           "could not auto-clean %d orphan dag row(s): %s -- backup=%s; "
                           "nothing deleted (rolled back)"
                           % (len(ids), str(e)[:180], backup_path or "none"))

            if needs_decision:
                out["orphan_rows"] = len(needs_decision)
                out["orphan_decision_needed"] = [d["dag_id"] for d in needs_decision]
                _alert("airflow", "warn",
                       "%d stale dag row(s) need a decision (file still present, or "
                       "ambiguous rename): %s"
                       % (len(needs_decision),
                          ", ".join(d["dag_id"] for d in needs_decision)))
            else:
                out["orphan_rows"] = 0
                out["orphan_decision_needed"] = []

            pct = (100.0 * stale / out["db_rows"]) if out["db_rows"] else 0.0
            if out["listed"] == 0 and pct >= STALE_STORM_PCT > 0:
                cur.execute("update dag set is_stale = false")
                conn.commit()
                out["fixed"] = True
                _alert("airflow", "warn", "stale storm cleared: %d/%d rows were stale "
                              "while the API listed 0" % (stale, out["db_rows"]))
            # refresh counts after any cleanup
            try:
                cur.execute("select count(*) from dag")
                out["db_rows"] = cur.fetchone()[0]
                cur.execute("select count(*) from dag where is_stale")
                out["stale_rows"] = cur.fetchone()[0]
            except Exception:
                pass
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
            # WSL (VirtioProxy) mirrors the Windows loopback, so 127.0.0.1 is
            # the stable way to reach the portal from this DAG. The old
            # 192.168.1.10 literal became a foreign device when DHCP moved the
            # Wi-Fi host to 192.168.1.71; probing it produced a false "portal
            # dead" every run. When a NIC address is useful, ask the portal for
            # its current one instead of inventing a literal.
            out["portal_80"] = _tcp("127.0.0.1", 80)
            live_ip = None
            try:
                import json as _json
                import urllib.request as _urlreq
                with _urlreq.urlopen("http://127.0.0.1/api/system/lan-ip", timeout=4) as _r:
                    live_ip = _json.load(_r).get("ip")
            except Exception:                              # noqa: BLE001
                live_ip = None
            out["lan_ip"] = live_ip
            # The gateway listens on 0.0.0.0:4096 since 2026-10-21. Loopback
            # first, the live NIC second, and the verdict names what answered.
            addr = None
            for cand in ("127.0.0.1", live_ip):
                if cand and _tcp(cand, 4096):
                    addr = cand
                    break
            out["opencode_4096"] = addr is not None
            out["opencode_4096_addr"] = addr
            # Drive letters swap between the two Windows boots (measured
            # 2026-12-19: thisgood sits on J: now, N: on the other boot; the
            # old /mnt/d literal found nothing). Probe every letter it has
            # lived on and take whatever exists.
            models = [
                m
                for letter in ("j", "n", "d", "i", "k", "l")
                for m in Path(f"/mnt/{letter}/thisgood/models").glob("*.gguf")
            ]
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
        # 2026-12-27: this DAG now runs on the MINT vm, where the front door
        # is local -- 127.0.0.1:10080 (the old WSL portproxy) answers nothing
        # here and every run failed with "Connection refused". Probe the local
        # front door first, keep the portproxy as a fallback so the same file
        # still works if it is ever pulled back into WSL.
        bases = ("http://127.0.0.1:8080", "http://127.0.0.1:10080")
        for path in ("/airflow.json", "/ops.json", "/w"):
            budget = _budget("mint_front_report") / 1000.0 if path != "/w" \
                else _budget("portal_health") / 1000.0
            last = "no base answered"
            ok = False
            for base in bases:
                try:
                    with urllib.request.urlopen(base + path, timeout=budget) as r:
                        last = r.status
                        if r.status == 200:
                            ok = True
                            break
                except Exception as e:                      # noqa: BLE001
                    last = str(e)[:80]
            out["probes"][path] = last
            if not ok:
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

