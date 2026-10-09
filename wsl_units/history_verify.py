#!/usr/bin/env python3
"""Post-restore verification, straight from the live metadata DB."""
import psycopg2

pg = psycopg2.connect(host="/tmp", port=5433, user="airflow", dbname="airflow")
cur = pg.cursor()

print("=" * 72)
print("row counts")
print("=" * 72)
for t in ("dag", "dag_run", "task_instance", "import_error"):
    cur.execute(f"select count(*) from {t}")
    print(f"  {t:<16} {cur.fetchone()[0]}")

print()
print("=" * 72)
print("dag_run per dag (visible = DAG file still in dags/)")
print("=" * 72)
cur.execute("""
    select r.dag_id,
           count(*) as runs,
           count(*) filter (where r.state='success') as ok,
           count(*) filter (where r.state='failed')  as failed,
           min(r.start_date)::date as first_day,
           max(r.start_date)::date as last_day
    from dag_run r group by 1 order by 2 desc
""")
for dag_id, runs, ok, failed, fd, ld in cur.fetchall():
    print(f"  {dag_id:<34} runs={runs:<4} ok={ok:<4} failed={failed:<4} {fd} .. {ld}")

print()
print("=" * 72)
print("task_instance states")
print("=" * 72)
cur.execute("select coalesce(state,'(null)') s, count(*) from task_instance group by 1 order by 2 desc")
for s, c in cur.fetchall():
    print(f"  {s:<18} {c}")

print()
print("=" * 72)
print("integrity: orphaned task_instances (FK is enforced, expect 0)")
print("=" * 72)
cur.execute("""
    select count(*) from task_instance ti
    left join dag_run r on r.dag_id=ti.dag_id and r.run_id=ti.run_id
    where r.id is null
""")
print("  orphaned TIs =", cur.fetchone()[0])

print()
print("  duplicate (dag_id, task_id, run_id, map_index) =", end=" ")
cur.execute("""
    select count(*) from (
      select dag_id, task_id, run_id, map_index from task_instance
      group by 1,2,3,4 having count(*) > 1
    ) x
""")
print(cur.fetchone()[0])

print()
print("  dag_run_id_seq =", end=" ")
cur.execute("select last_value, is_called from dag_run_id_seq")
seq = cur.fetchone()
cur.execute("select max(id) from dag_run")
print(f"last_value={seq[0]} called={seq[1]}  max(dag_run.id)={cur.fetchone()[0]}")

print()
print("=" * 72)
print("runs still in a non-terminal state (must be 0 -- scheduler would run them)")
print("=" * 72)
cur.execute("select dag_id, run_id, state from dag_run where state not in ('success','failed')")
rows = cur.fetchall()
print(f"  count = {len(rows)}")
for r in rows:
    print("   ", r)
