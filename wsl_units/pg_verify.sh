#!/usr/bin/env bash
export LD_LIBRARY_PATH=$HOME/pgsrv/pgserver.libs
P=$HOME/pgsrv/pgserver/pginstall/bin/psql
echo "=== row counts in POSTGRES ==="
$P -h 127.0.0.1 -p 5433 -U airflow -d airflow -c "
select 'dag' t, count(*) from dag
union all select 'dag_run', count(*) from dag_run
union all select 'task_instance', count(*) from task_instance
union all select 'serialized_dag', count(*) from serialized_dag;
"
echo "=== is airflow.db still being written? (sqlite mtime) ==="
stat -c '%y  %s bytes' /home/this-project/airflow/airflow.db
echo "=== active conns to postgres from airflow ==="
$P -h 127.0.0.1 -p 5433 -U airflow -d airflow -tAc \
  "select count(*) from pg_stat_activity where datname='airflow';"
