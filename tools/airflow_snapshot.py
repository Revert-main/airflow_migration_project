"""Read Airflow's DAG table and each DAG's newest run directly from Postgres.

Why this exists: the REST api-server on this box has 4 GiB of WSL RAM to share
with the MCP process tree. A per-DAG `dagRuns` fan-out (65 calls) pushed its RSS
from 143 MB to 390 MB and it stopped answering; even a 6-wide fan-out killed it
during a panel load. The metadata DB answers the same question with one
`DISTINCT ON` query in under a second, so the aggregate read goes through the
DB while the write/control surface keeps using the REST API as its authority.

Run with the Airflow venv python; prints one JSON object to stdout. No secrets
are printed -- the connection string is read from airflow.cfg at run time.
"""

import json
import os
import sys

try:
    import psycopg2
except ImportError:
    print(json.dumps({"ok": False, "error": "psycopg2 not installed"}))
    sys.exit(0)

AIRFLOW_HOME = os.environ.get("AIRFLOW_HOME", "/home/this-project/airflow")


def load_dsn():
    """Take sql_alchemy_conn from airflow.cfg without exposing it in output."""
    cfg = os.path.join(AIRFLOW_HOME, "airflow.cfg")
    with open(cfg, "r", encoding="utf-8") as handle:
        for line in handle:
            if line.strip().startswith("sql_alchemy_conn"):
                return line.split("=", 1)[1].strip()
    raise RuntimeError("sql_alchemy_conn not found in " + cfg)


def iso(value):
    return value.isoformat() if value is not None else None


def main():
    try:
        dsn = load_dsn()
        # The cfg uses a postgresql+psycopg2 URL and a Unix socket; psycopg2
        # wants a libpq connection string, so assemble it from the parsed URL.
        from urllib.parse import urlparse, parse_qs
        u = urlparse(dsn.replace("postgresql+psycopg2://", "postgresql://"))
        q = parse_qs(u.query)
        # This box's cfg puts the Unix socket and port in the query string
        # (`...?host=/tmp&port=5433`), not in the URL authority.
        host = q.get("host", [None])[0] or u.hostname or "/tmp"
        port = int(q.get("port", [None])[0] or u.port or 5432)
        dbname = (u.path or "/airflow").lstrip("/")
        conn = psycopg2.connect(dbname=dbname, user=u.username,
                                password=u.password or "", host=host,
                                port=port, connect_timeout=5)
        try:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT d.dag_id, d.is_paused, d.is_stale,
                           d.timetable_summary, d.description,
                           d.relative_fileloc, d.fileloc,
                           r.state, r.run_id, r.run_after, r.queued_at,
                           r.start_date, r.end_date
                    FROM dag d
                    LEFT JOIN (
                        SELECT DISTINCT ON (dag_id) dag_id, state, run_id,
                               run_after, queued_at, start_date, end_date
                        FROM dag_run
                        ORDER BY dag_id, run_after DESC
                    ) r ON r.dag_id = d.dag_id
                    ORDER BY d.dag_id
                """)
                rows = []
                for row in cur.fetchall():
                    (dag_id, paused, stale, schedule, description, relative,
                     fileloc, state, run_id, run_after, queued, started,
                     ended) = row
                    rows.append({
                        "dag_id": dag_id,
                        "display": dag_id,
                        "paused": bool(paused),
                        "stale": bool(stale),
                        "schedule": schedule or "",
                        "description": description or "",
                        "file": relative or "",
                        "fileloc": fileloc or "",
                        "last_state": state,
                        "last_run": iso(ended or started or queued or run_after),
                        "last_run_id": run_id,
                        "last_start": iso(started),
                        "last_end": iso(ended),
                        "last_note": "",
                        "queued": iso(queued),
                        # Raw-REST aliases. /api/control/overview and
                        # /api/control/dags pass these straight to pages/control.html
                        # and ops/ops.html, which read the Airflow 3 field names.
                        "dag_display_name": dag_id,
                        "is_paused": bool(paused),
                        "has_import_errors": False,
                        "timetable_periodic": bool(schedule),
                        "timetable_summary": schedule or "",
                        "relative_fileloc": relative or ""
                    })
                cur.execute("SELECT filename, stacktrace FROM import_error "
                            "LIMIT 100")
                errors = [{"file": r[0] or "?", "message": (r[1] or "")[-400:]}
                          for r in cur.fetchall()]
                error_files = {os.path.basename(e["file"]) for e in errors}
                for row in rows:
                    row["has_import_errors"] = (
                        os.path.basename(row["file"] or row["fileloc"]) in error_files
                    )
                # The control API's last_run map used to come from 66 per-DAG
                # dagRuns calls. The DISTINCT ON join above already holds the
                # same newest row, so expose it in the REST shape here instead.
                last_run = {}
                for row in rows:
                    if row["last_run_id"]:
                        last_run[row["dag_id"]] = {
                            "state": row["last_state"],
                            "dag_run_id": row["last_run_id"],
                            "run_id": row["last_run_id"],
                            "start_date": row["last_start"],
                            "end_date": row["last_end"],
                            "run_after": row["last_run"]
                        }
                cur.execute("SELECT dag_id, COUNT(*) FROM dag_run "
                            "WHERE state='running' GROUP BY dag_id")
                running_by_dag = {r[0]: r[1] for r in cur.fetchall()}

                # Component health from the `job` heartbeats: the api-server's
                # /monitor/health is only three REST calls, but on this box even
                # three were enough to tip a degraded api-server over the edge.
                # The same verdict is in the DB, which this process already has
                # open. Job types measured here: SchedulerJob, TriggererJob,
                # DagProcessorJob (metadatabase is healthy if this query ran).
                from datetime import datetime, timezone
                now = datetime.now(timezone.utc)
                cur.execute("SELECT job_type, state, latest_heartbeat FROM job "
                            "ORDER BY latest_heartbeat DESC")
                latest = {}
                for job_type, state, beat in cur.fetchall():
                    if job_type not in latest:
                        latest[job_type] = (state, beat)
                def comp(name, job_type, limit):
                    state, beat = latest.get(job_type, (None, None))
                    age = None
                    if beat is not None:
                        if beat.tzinfo is None:
                            beat = beat.replace(tzinfo=timezone.utc)
                        age = max(0, round((now - beat).total_seconds()))
                    healthy = state == 'running' and age is not None and age <= limit
                    return name, {
                        'status': 'healthy' if healthy else 'unhealthy',
                        'heartbeat': iso(beat), 'age_seconds': age
                    }
                comps = dict([
                    comp('metadatabase', 'MetadataDatabaseJob', 300),
                    comp('scheduler', 'SchedulerJob', 120),
                    comp('triggerer', 'TriggererJob', 120),
                    comp('dag_processor', 'DagProcessorJob', 180)
                ])
                # metadatabase has no heartbeat row: this process is connected.
                comps['metadatabase'] = {'status': 'healthy',
                                         'heartbeat': None, 'age_seconds': None}
                unhealthy = [k for k, v in comps.items() if v['status'] != 'healthy']
                health = {'reachable': True,
                          'healthy': len(unhealthy) == 0,
                          'components': comps, 'unhealthy': unhealthy}

                # Pool occupancy from task_instance rows. Airflow 3 renamed the
                # pool table to slot_pool and the REST /pools response counts
                # running/queued/deferred slots; derive the same numbers here.
                cur.execute("""
                    SELECT p.pool, p.slots,
                           COALESCE(SUM(CASE WHEN ti.state IN
                              ('running','queued','scheduled') THEN ti.pool_slots
                              ELSE 0 END), 0) AS occupied,
                           COALESCE(SUM(CASE WHEN ti.state='running'
                              THEN ti.pool_slots ELSE 0 END), 0) AS running,
                           COALESCE(SUM(CASE WHEN ti.state IN
                              ('queued','scheduled') THEN ti.pool_slots
                              ELSE 0 END), 0) AS queued,
                           COALESCE(SUM(CASE WHEN ti.state='deferred'
                              THEN ti.pool_slots ELSE 0 END), 0) AS deferred
                    FROM slot_pool p
                    LEFT JOIN task_instance ti ON ti.pool = p.pool
                    GROUP BY p.pool, p.slots ORDER BY p.pool
                """)
                pools = []
                for r in cur.fetchall():
                    slots, occupied = r[1], r[2]
                    pools.append({
                        'name': r[0], 'slots': slots,
                        'occupied': occupied, 'running': r[3],
                        'queued': r[4], 'deferred': r[5],
                        # REST /pools field names used by pages/control.html.
                        'occupied_slots': occupied,
                        'running_slots': r[3], 'queued_slots': r[4],
                        'deferred_slots': r[5],
                        'open_slots': -1 if slots < 0 else max(0, slots - occupied)
                    })
                try:
                    from importlib.metadata import version as pkg_version
                    af_version = pkg_version('apache-airflow')
                except Exception:
                    af_version = None
        finally:
            conn.close()
        print(json.dumps({"ok": True, "error": None,
                          "dags": rows, "import_errors": errors,
                          "last_run": last_run,
                          "running_by_dag": running_by_dag,
                          "health": health, "pools": pools,
                          "version": af_version}))
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))


if __name__ == "__main__":
    main()
