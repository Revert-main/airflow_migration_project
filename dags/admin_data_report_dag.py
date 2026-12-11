# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:32.939226
"""admin_data_report: publish the admin-zone data that the system actually runs on.

The Admin zone (Connections / Variables / Pools / Plugins / Providers /
Config in the Airflow UI) now holds real, curated data: the seven essential
variables (portal/Mint/Airflow-UI URLs, the 3ds Max batch path, the
notification channels, the watchdog threshold, the shift-log default) and
two workload pools (max_render = 1 slot, automation = 4 slots).

Nothing read any of it. Data nobody reads is decoration, so this DAG is
the reader: once a day (and on trigger) it reads every key back, checks
every pool, writes the same verdict block the other DAGs write (Markdown +
JSON via infinity_summary), and posts a one-line summary to the shift
record so a human sees it in /shifts without opening Airflow.

Pool: `automation`. It writes files and posts HTTP, so it shares the
automation budget with the watchdog and maintenance DAGs instead of
running unbounded beside them.

Variable reads use Variable.get with a default for each key, so a missing
variable degrades to WARN with the missing keys named, never to a crash:
the report is exactly where a missing key should be visible.
"""

from __future__ import annotations

import datetime
import json
import urllib.error
import urllib.request

from airflow.sdk import dag, task

try:
    from airflow.sdk import Variable  # Airflow 3 task SDK
except ImportError:  # older layout: the model still works inside a task
    from airflow.models import Variable

from infinity_summary import FAIL, PASS, WARN, summarise

KEYS = [
    "whatisthis_portal_url",
    "whatisthis_mint_url",
    "whatisthis_airflow_ui_url",
    "maxtool_3dsmax_batch",
    "notify_channels",
    "watchdog_threshold",
    "shift_log_source_default",
]

API_BASE = "http://127.0.0.1:8091/api/v2"
# Standard (measured 2026-12-12): from the guest the host portal answers on
# the shared loopback; the VMnet8 literal 192.168.108.1 has no guest route
# (route table is LAN-only) and the Wi-Fi LAN literal fails the hairpin.
PORTAL_BASE = "http://127.0.0.1"  # the Windows host, from inside WSL


def _get_json(url: str, timeout: int = 15) -> dict:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8", "replace"))
    except Exception as exc:  # the report must say what failed, not hide it
        return {"_error": "%s: %s" % (type(exc).__name__, exc)}


@dag(
    dag_id="admin_data_report",
    schedule="@daily",
    start_date=datetime.datetime(2026, 11, 9),
    catchup=False,
    max_active_runs=1,
    tags=["admin", "variables", "pools", "maintenance"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md="""## admin_data_report

Reads the seven essential Airflow Variables and the workload Pools back,
writes the standard Markdown + JSON verdict block, and posts a one-liner
to the shift record. This is what makes the admin data *working* data:
every key it shows in the UI is read here every day, and a missing key
shows up as WARN naming the gap instead of silently rotting.
""",
)
def admin_data_report():

    @task(pool="automation")
    def read_admin_data() -> dict:
        variables = {}
        missing = []
        for key in KEYS:
            try:
                variables[key] = Variable.get(key, default_var="")
            except Exception as exc:  # a store problem is a WARN with a name
                variables[key] = "<error: %s>" % exc
            if not variables[key]:
                missing.append(key)

        pools_payload = _get_json(API_BASE + "/pools")
        pools = {}
        if isinstance(pools_payload, dict) and "pools" in pools_payload:
            for p in pools_payload["pools"]:
                pools[p["name"]] = p["slots"]
        pools_error = pools_payload.get("_error") if isinstance(pools_payload, dict) else None

        conns_payload = _get_json(API_BASE + "/connections?limit=100")
        connections = conns_payload.get("total_entries") \
            if isinstance(conns_payload, dict) else None

        return {
            "variables": variables,
            "missing": missing,
            "pools": pools,
            "pools_error": pools_error,
            "connections_total": connections,
        }

    @task(pool="automation", trigger_rule="all_done")
    def write_report(data: dict) -> dict:
        vars_out = data.get("variables") or {}
        missing = data.get("missing") or []
        counts = {k: ("set" if v else "MISSING") for k, v in vars_out.items()}

        rows = dict(counts)
        rows["variables set"] = "%d of %d" % (len(KEYS) - len(missing), len(KEYS))
        rows["pools"] = ", ".join(
            "%s=%s" % (n, s) for n, s in sorted((data.get("pools") or {}).items())) or "none"
        rows["connections"] = str(data.get("connections_total") or "?")

        notes = []
        if missing:
            notes.append("missing variables: " + ", ".join(missing))
        if data.get("pools_error"):
            notes.append("pool read failed: " + str(data["pools_error"]))

        if missing or data.get("pools_error"):
            overall = WARN
        elif len(data.get("pools") or {}) < 2:
            overall = WARN
            notes.append("expected workload pools (max_render, automation) are absent")
        else:
            overall = PASS

        payload = summarise(
            dag_id="admin_data_report",
            headline="admin-zone data read back: %d of %d variables, %d pools, %s connections"
                     % (len(KEYS) - len(missing), len(KEYS),
                        len(data.get("pools") or {}),
                        data.get("connections_total") or "?"),
            rows=rows,
            overall=overall,
            notes=notes or None,
        )

        # One line into the shift record, from the same truck the other
        # DAGs use: if the portal cannot be reached, say so in the report
        # rather than failing a healthy admin read.
        text = ("admin data report: %s (%d/%d variables set, pools %s, %s connections)"
                % (overall, len(KEYS) - len(missing), len(KEYS),
                   rows["pools"], rows["connections"]))
        payload = dict(payload)
        try:
            body = json.dumps({"text": text, "kind": "work",
                               "source": "admin_data_report"}).encode()
            req = urllib.request.Request(PORTAL_BASE + "/api/truth/note", data=body,
                                         headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=15) as r:
                payload["shift_log"] = "posted (%s)" % r.status
        except Exception as exc:
            payload["shift_log"] = "not posted: %s: %s" % (type(exc).__name__, exc)
        return payload

    write_report(read_admin_data())


admin_data_report()
