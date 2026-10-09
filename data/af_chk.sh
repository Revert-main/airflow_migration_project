#!/bin/bash
echo "--- log ---"
tail -20 /root/afbak/upgrade.log 2>&1
echo "--- current state ---"
V=/home/this-project/.venvs/airflow-migration-331
$V/bin/python -c "import airflow;print('airflow', airflow.__version__)" 2>&1 | tail -1
for s in airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker; do
  echo "  $s = $(systemctl is-active $s 2>&1)"
done

# time: real 2026-10-05T00:20:05.093Z  |  warped 2026-10-05T00:20:05.137Z (+00:00:00.044)  |  5.0x  |  saved 0.044s  |  real 00:00:00.011  |  modelled 00:00:00.055  |  timesession: saved by the session that wrote it
