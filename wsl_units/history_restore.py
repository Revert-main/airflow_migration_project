#!/usr/bin/env python3
"""Restore Airflow 3.x run history (dag_run + task_instance) from the old SQLite
metadata DB into the live PostgreSQL metadata DB.

The two schemas for these two tables are identical, so this is a column-intersection
copy -- nothing is invented. Rows that already exist in PostgreSQL are skipped, and
foreign keys that point at tables we are NOT restoring (backfill, dag_version,
log_template, trigger, job) are set to NULL so the insert cannot fail or dangle.

Default mode is --dry-run. Pass --apply to write.

    python history_restore.py                 # report only
    python history_restore.py --apply         # write
"""
import argparse
import json
import os
import sqlite3
import sys
from collections import Counter

import psycopg2
import psycopg2.extras

SQLITE = os.path.expanduser("~/airflow/airflow.db")
PG = dict(host="/tmp", port=5433, user="airflow", dbname="airflow")

# FKs / bookkeeping columns that point at tables outside the restore scope.
NULL_OUT = {
    "dag_run": ("backfill_id", "created_dag_version_id", "log_template_id",
                "creating_job_id", "scheduled_by_job_id"),
    "task_instance": ("dag_version_id", "trigger_id", "queued_by_job_id"),
}
JSON_COLS = {"dag_run": ("conf", "context_carrier"),
             "task_instance": ("context_carrier", "next_kwargs")}

# A run left non-terminal from a dead metadata DB would be picked up by the LIVE
# scheduler and genuinely executed. Airflow itself marks interrupted runs failed;
# we do the same instead of letting a week-old task fire.
RUN_TERMINAL = {"success", "failed"}
TI_TERMINAL = {"success", "failed", "skipped", "upstream_failed", "removed"}


def log(msg):
    print(msg, flush=True)


def sqlite_columns(cur, table):
    cur.execute(f"PRAGMA table_info({table})")
    return [r[1] for r in cur.fetchall()]


def pg_columns(cur, table):
    cur.execute(
        """SELECT column_name FROM information_schema.columns
           WHERE table_name = %s ORDER BY ordinal_position""",
        (table,),
    )
    return [r[0] for r in cur.fetchall()]


def hex32_to_uuid(value):
    """SQLite stores Airflow 3 uuids as 32 hex chars with no hyphens."""
    if value is None:
        return None
    value = str(value)
    if len(value) == 32 and "-" not in value:
        return f"{value[:8]}-{value[8:12]}-{value[12:16]}-{value[16:20]}-{value[20:]}"
    return value


def prepare(table, row, columns, pg_cols):
    out = {}
    for name in columns:
        if name not in pg_cols:
            continue
        value = row.get(name)
        if name in NULL_OUT[table]:
            value = None
        if name == "created_dag_version_id":
            value = hex32_to_uuid(value)
        if name == "id" and table == "task_instance":
            value = hex32_to_uuid(value)
        if name in JSON_COLS[table] and value is not None:
            if isinstance(value, (bytes, bytearray)):
                value = value.decode("utf-8")
            value = json.dumps(json.loads(value))
        out[name] = value
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="actually write to PostgreSQL")
    args = ap.parse_args()
    apply = args.apply

    log(f"sqlite = {SQLITE}  ({os.path.getsize(SQLITE):,} bytes)")
    log(f"postgres = {PG['host']}:{PG['port']}/{PG['dbname']}")
    log(f"MODE = {'APPLY (writing)' if apply else 'DRY-RUN (read only)'}")
    log("")

    sq = sqlite3.connect(f"file:{SQLITE}?mode=ro", uri=True)
    sq.row_factory = sqlite3.Row
    s_cur = sq.cursor()

    pg = psycopg2.connect(**PG)
    p_cur = pg.cursor()

    plan = {}
    for table in ("dag_run", "task_instance"):
        s_cols = sqlite_columns(s_cur, table)
        p_cols = set(pg_columns(p_cur, table))
        shared = [c for c in s_cols if c in p_cols]
        dropped = [c for c in s_cols if c not in p_cols]
        log(f"[{table}] sqlite cols={len(s_cols)} shared={len(shared)} dropped={dropped}")
        plan[table] = (shared, p_cols)

    # dag_run: let PostgreSQL's own sequence hand out ids so we never collide.
    s_cur.execute("SELECT * FROM dag_run ORDER BY id")
    src_runs = [dict(r) for r in s_cur.fetchall()]

    p_cur.execute("SELECT dag_id, run_id, logical_date FROM dag_run")
    existing = {(r[0], r[1], str(r[2])) for r in p_cur.fetchall()}
    p_cur.execute("SELECT dag_id, run_id, logical_date FROM dag_run")
    live_runs = p_cur.fetchall()
    existing = {(r[0], r[1], str(r[2])) for r in live_runs}
    existing_pairs = {(r[0], r[1]) for r in live_runs}

    def norm_dt(v):
        if v is None:
            return None
        s = str(v).replace(" ", "T")
        return s

    to_insert, skipped = [], []
    neutralized_runs = []
    for r in src_runs:
        key = (r["dag_id"], r["run_id"], norm_dt(r["logical_date"]))
        if key in existing or (r["dag_id"], r["run_id"]) in existing_pairs:
            skipped.append(r)
        else:
            to_insert.append(r)
            if r["state"] not in RUN_TERMINAL:
                neutralized_runs.append(r)

    log("")
    log(f"dag_run: source={len(src_runs)}  already in postgres={len(skipped)}  to insert={len(to_insert)}")
    if skipped:
        log("  runs already present in postgres (kept as-is, NOT overwritten):")
        for r in sorted(skipped, key=lambda x: x["id"]):
            log(f"    sqlite id={r['id']:<4} {r['dag_id']:<34} {r['run_id']}  state={r['state']}")

    s_cur.execute("SELECT state, count(*) FROM dag_run GROUP BY state ORDER BY 2 DESC")
    log("  source state distribution: " + ", ".join(f"{st}={c}" for st, c in s_cur.fetchall()))

    keep_pairs = {(r["dag_id"], r["run_id"]) for r in to_insert} | existing_pairs
    s_cur.execute("SELECT * FROM task_instance")
    src_tis = [dict(r) for r in s_cur.fetchall()]
    ti_candidates = [t for t in src_tis if (t["dag_id"], t["run_id"]) in keep_pairs]
    dropped_runs_ti = len(src_tis) - len(ti_candidates)
    log(f"task_instance: source={len(src_tis)}  matching restored/live runs={len(ti_candidates)}  (of dangling runs={dropped_runs_ti})")
    log("  source state distribution: " + ", ".join(
        f"{st}={c}" for st, c in Counter(t["state"] for t in ti_candidates).most_common()))

    p_cur.execute("SELECT id::text FROM task_instance")
    live_ti_ids = {r[0].replace("-", "") for r in p_cur.fetchall()}
    seen = set()
    ti_final, ti_dupes = [], 0
    for t in ti_candidates:
        uid = str(t["id"]).replace("-", "")
        if uid in live_ti_ids or uid in seen:
            ti_dupes += 1
            continue
        seen.add(uid)
        ti_final.append(t)
    log(f"  task_instance to insert={len(ti_final)}  skipped (already present / dup in source)={ti_dupes}")

    neutral_ti = [t for t in ti_final
                  if t["state"] not in TI_TERMINAL
                  and (t["dag_id"], t["run_id"]) in {(r["dag_id"], r["run_id"]) for r in neutralized_runs}]
    if neutralized_runs:
        log("")
        log(f"  SAFETY: {len(neutralized_runs)} run(s) were left non-terminal by the dead DB and will be")
        log("          written as state='failed' so the live scheduler cannot execute them:")
        for r in neutralized_runs:
            log(f"    {r['dag_id']:<34} {r['run_id']}  was '{r['state']}' -> 'failed'")
        log(f"          and {len(neutral_ti)} of their task_instance(s) -> 'failed'")

    # runs belonging to DAGs that no longer exist on disk
    p_cur.execute("SELECT dag_id FROM dag")
    live_dags = {r[0] for r in p_cur.fetchall()}
    orphan = Counter(r["dag_id"] for r in to_insert if r["dag_id"] not in live_dags)
    if orphan:
        log("")
        log("  NOTE: these runs belong to DAG files that no longer exist in dags/ "
            "(stored, but not shown in the UI until the DAG comes back):")
        for dag_id, cnt in orphan.most_common():
            log(f"    {dag_id}: {cnt} runs")

    log("")
    log("per-dag runs that will be added:")
    for dag_id, cnt in Counter(r["dag_id"] for r in to_insert).most_common():
        log(f"  {dag_id:<34} +{cnt}")

    if not apply:
        log("")
        log("DRY-RUN OK -- nothing written. Re-run with --apply to restore.")
        return 0

    # ---------------- write ----------------
    dr_shared, _ = plan["dag_run"]
    dr_cols = [c for c in dr_shared if c not in NULL_OUT["dag_run"] and c != "id"]
    dr_cols = [c for c in dr_cols if c != "created_dag_version_id"]
    dr_cols = [c for c in dr_cols if c in plan["dag_run"][1]]

    restored = []
    neutral_pairs = {(r["dag_id"], r["run_id"]) for r in neutralized_runs}
    with pg.cursor() as cur:
        for r in to_insert:
            vals = prepare("dag_run", r, dr_shared, plan["dag_run"][1])
            if (r["dag_id"], r["run_id"]) in neutral_pairs:
                vals["state"] = "failed"
            row = [vals.get(c) for c in dr_cols]
            cur.execute(
                f"INSERT INTO dag_run ({','.join(dr_cols)}) "
                f"VALUES ({','.join(['%s'] * len(dr_cols))}) RETURNING id",
                row,
            )
            restored.append(cur.fetchone()[0])
    log("")
    log(f"inserted {len(restored)} dag_run rows (ids from dag_run_id_seq)")

    ti_shared, _ = plan["task_instance"]
    ti_cols = [c for c in ti_shared if c not in NULL_OUT["task_instance"]]
    ti_cols = [c for c in ti_cols if c in plan["task_instance"][1]]
    inserted_ti, flipped_ti = 0, 0
    with pg.cursor() as cur:
        for t in ti_final:
            vals = prepare("task_instance", t, ti_shared, plan["task_instance"][1])
            if ((t["dag_id"], t["run_id"]) in neutral_pairs
                    and t["state"] not in TI_TERMINAL):
                vals["state"] = "failed"
                flipped_ti += 1
            row = [vals.get(c) for c in ti_cols]
            cur.execute(
                f"INSERT INTO task_instance ({','.join(ti_cols)}) "
                f"VALUES ({','.join(['%s'] * len(ti_cols))}) "
                f"ON CONFLICT DO NOTHING",
                row,
            )
            inserted_ti += cur.rowcount
        log(f"inserted {inserted_ti} task_instance rows ({flipped_ti} written as 'failed' for safety)")

        cur.execute("SELECT setval('dag_run_id_seq', GREATEST((SELECT max(id) FROM dag_run), 1))")
        log(f"dag_run_id_seq now at {cur.fetchone()[0]}")

    pg.commit()

    with pg.cursor() as cur:
        cur.execute("SELECT count(*) FROM dag_run")
        runs = cur.fetchone()[0]
        cur.execute("SELECT count(*) FROM task_instance")
        tis = cur.fetchone()[0]
    log("")
    log(f"POST-CHECK  dag_run={runs}  task_instance={tis}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
