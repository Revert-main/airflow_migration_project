#!/bin/bash
V=/home/this-project/.venvs/airflow-migration-331
P=$V/bin/pip
LOG=/root/afbak/upgrade.log
mkdir -p /root/afbak
exec > >(tee -a $LOG) 2>&1
echo "=== start $(date '+%F %T') ==="

echo "--- 1. backup ---"
su -s /bin/bash this-project -c "$P freeze" > /root/afbak/freeze_331.txt 2>/dev/null
echo "freeze lines: $(wc -l < /root/afbak/freeze_331.txt)"
$V/bin/python -c "import airflow;print('before:', airflow.__version__)" 2>&1 | tail -1

echo "--- 2. stop services ---"
for s in airflow-scheduler airflow-triggerer airflow-celery-worker airflow-api-server; do
  systemctl stop $s 2>/dev/null && echo "  stopped $s"
done

echo "--- 3. upgrade ---"
su -s /bin/bash this-project -c "$P install --upgrade 'apache-airflow==3.3.2'" 2>&1 | tail -6
echo "pip exit: $?"

echo "--- 4. result ---"
$V/bin/python -c "import airflow;print('after:', airflow.__version__)" 2>&1 | tail -1

echo "--- 5. start services back ---"
for s in airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker; do
  systemctl start $s 2>/dev/null && echo "  started $s"
done
sleep 12
for s in airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker; do
  echo "  $s = $(systemctl is-active $s)"
done
echo "=== done $(date '+%F %T') ==="
echo DONE >> $LOG

# time: real 2026-10-05T00:11:57.788Z  |  warped 2026-10-05T00:11:57.808Z (+00:00:00.020)  |  5.0x  |  saved 0.020s  |  real 00:00:00.005  |  modelled 00:00:00.025  |  timesession: saved by the session that wrote it
