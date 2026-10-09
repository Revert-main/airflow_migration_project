#!/usr/bin/env bash
export LD_LIBRARY_PATH=$HOME/pgsrv/pgserver.libs
P=$HOME/pgsrv/pgserver/pginstall/bin/psql

echo "=== airflow.cfg says ==="
grep -E '^sql_alchemy_conn' /home/this-project/airflow/airflow.cfg

echo "=== processes holding the SQLITE file open ==="
for p in $(pgrep -f airflow); do
  if ls -l /proc/$p/fd 2>/dev/null | grep -q "airflow\.db"; then
    echo "  pid $p : $(tr '\0' ' ' < /proc/$p/cmdline | cut -c1-72)"
  fi
done

echo "=== non-psql clients connected to the airflow database ==="
$P -h 127.0.0.1 -p 5433 -U airflow -d airflow -c "
select application_name, client_addr, state, count(*)
from pg_stat_activity
where datname='airflow'
group by 1,2,3 order by 4 desc;"

echo "=== dag_run count via a fresh python connection (same URL as airflow.cfg) ==="
/home/this-project/.venvs/airflow-migration-331/bin/python - <<'PY'
import os
os.environ.setdefault("AIRFLOW_HOME", "/home/this-project/airflow")
from airflow.utils.db import initdb
from airflow.models.dagrun import DagRun
from airflow.utils.session import create_session
try:
    with create_session() as s:
        n = s.query(DagRun).count()
        print("  dag_run rows visible to Airflow ORM:", n)
except Exception as e:
    print("  ERR", type(e).__name__, str(e)[:200])
PY
