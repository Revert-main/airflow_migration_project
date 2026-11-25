"""Measure the Airflow metadata DB the way system_guard does, from Windows.

The guard connects with psycopg2 over the WSL unix socket:
    psycopg2.connect(host="/tmp", port=5433, user="airflow",
                      password="airflow", dbname="airflow")
That socket lives inside the distro, so the query has to run inside WSL. The
WSL command line on this box times out at random (WSAETIMEDOUT), so this runs
as an Airflow task instead: the task runner lives inside the distro and has
the same psycopg2 available.

Run it by writing this file to the project and letting the DAG below call it.
"""
from __future__ import annotations

import datetime as dt
import json
from pathlib import Path

from airflow.sdk import dag, task

PROJECT = Path("/mnt/c/Users/User/airflow_migration_project")
OUT = PROJECT / "data" / "dag_rows_probe.json"


@dag(schedule=None, start_date=dt.datetime(2026, 11, 10, tzinfo=dt.timezone.utc),
     catchup=False, max_active_runs=1, tags=["probe"])
def dag_rows_probe():
    @task
    def probe() -> str:
        import psycopg2
        conn = psycopg2.connect(host="/tmp", port=5433, user="airflow",
                                password="airflow", dbname="airflow")
        cur = conn.cursor()
        out = {}

        def q(sql, label):
            cur.execute(sql)
            cols = [d[0] for d in cur.description]
            rows = cur.fetchall()
            out[label] = {"columns": cols,
                          "rows": [[str(x) for x in r] for r in rows[:60]],
                          "count": len(rows)}
            return out[label]

        q("""
        select tc.table_name, kcu.column_name, rc.constraint_name, rc.delete_rule
        from information_schema.table_constraints tc
        join information_schema.key_column_usage kcu
          on tc.constraint_name = kcu.constraint_name
        join information_schema.constraint_column_usage ccu
          on ccu.constraint_name = tc.constraint_name
        join information_schema.referential_constraints rc
          on rc.constraint_name = tc.constraint_name
        where tc.constraint_type = 'FOREIGN KEY'
          and ccu.table_name in ('dag','dag_version')
        order by ccu.table_name, tc.table_name
        """, "foreign_keys")

        q("""
        select
          (select count(*) from dag) as dag_rows,
          (select count(*) from dag where is_stale) as stale_rows,
          (select count(*) from dag_version) as dag_version_rows,
          (select count(*) from dag_run) as dag_run_rows,
          (select count(*) from task_instance) as task_instance_rows
        """, "counts")

        q("""
        select d.dag_id, d.is_stale,
          (select count(*) from dag_run dr where dr.dag_id = d.dag_id) as runs,
          (select count(*) from dag_version dv where dv.dag_id = d.dag_id) as versions,
          (select count(*) from task_instance ti where ti.dag_id = d.dag_id) as tis
        from dag d where d.is_stale order by d.last_parsed_time
        """, "stale_dags")

        q("""
        select tablename from pg_tables where schemaname='public'
          and (tablename like 'dag%' or tablename like 'task%' or tablename like '%run%')
        order by 1
        """, "related_tables")

        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(json.dumps(out, indent=2, ensure_ascii=False), encoding="utf-8")
        return str(OUT)

    probe()


dag_rows_probe()
