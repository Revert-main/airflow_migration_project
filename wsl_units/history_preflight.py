#!/usr/bin/env python3
"""Pre-flight: report what the restore would touch, and anything the live scheduler
could act on afterwards (running/queued runs, runnable task instances)."""
import os
import sqlite3

import psycopg2

sq = sqlite3.connect("file:%s?mode=ro" % os.path.expanduser("~/airflow/airflow.db"), uri=True)
pg = psycopg2.connect(host="/tmp", port=5433, user="airflow", dbname="airflow")
_pg_cur = pg.cursor()

s_pairs = set(sq.execute("select dag_id, run_id from dag_run").fetchall())
_pg_cur.execute("select dag_id, run_id from dag_run")
p_pairs = set(_pg_cur.fetchall())
print(f"sqlite runs={len(s_pairs)}  pg runs={len(p_pairs)}")
print(f"overlap on (dag_id, run_id) = {len(s_pairs & p_pairs)}")
for row in sorted(s_pairs & p_pairs):
    print("   COLLIDE", row)
print()

print("sqlite runs of infinity_system_health:")
for row in sq.execute(
    "select run_id, state, start_date, logical_date from dag_run where dag_id='infinity_system_health' order by id"
):
    print("   ", row)
print()

print("sqlite runs NOT in a terminal state:")
for row in sq.execute(
    "select id, dag_id, run_id, state, start_date from dag_run where state not in ('success','failed')"
):
    print("   ", row)
print()

print("sqlite task_instances the scheduler could pick up:")
q = (
    "select dag_id, run_id, task_id, state, try_number, map_index, queued_dttm, scheduled_dttm "
    "from task_instance where state is null or state in ('up_for_retry','running','queued','scheduled')"
)
for row in sq.execute(q):
    print("   ", row)
print()

print("pg dag_run id gaps / sequence:")
cur = pg.cursor()
cur.execute("select last_value, is_called from dag_run_id_seq")
print("   dag_run_id_seq =", cur.fetchone())
cur.execute("select max(id), count(*) from dag_run")
print("   max(id), count =", cur.fetchone())
