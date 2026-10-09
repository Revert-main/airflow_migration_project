#!/usr/bin/env bash
export LD_LIBRARY_PATH=$HOME/pgsrv/pgserver.libs
P=$HOME/pgsrv/pgserver/pginstall/bin/psql
echo "=== POSTGRES (live) ==="
$P -h 127.0.0.1 -p 5433 -U airflow -d airflow -c "
select 'dag' t, count(*) from dag
union all select 'dag_run', count(*) from dag_run
union all select 'task_instance', count(*) from task_instance
union all select 'serialized_dag', count(*) from serialized_dag;
"
echo "=== SQLITE (old, retained) ==="
python3 - <<'PY'
import sqlite3
c = sqlite3.connect("file:/home/this-project/airflow/airflow.db?mode=ro", uri=True)
for t in ("dag", "dag_run", "task_instance", "serialized_dag"):
    print(f"  {t:16}", c.execute(f"select count(*) from {t}").fetchone()[0])
PY
