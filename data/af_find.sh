#!/bin/bash
echo "=== airflow-api-server unit: ExecStart ==="
systemctl cat airflow-api-server 2>/dev/null | grep -E "ExecStart|Environment|WorkingDirectory|User=" | head -8
echo "=== the python actually in use ==="
EX=$(systemctl show airflow-api-server -p ExecStart --value 2>/dev/null | grep -oE "^[^ ]*python[^ ]*" | head -1)
echo "exe from unit: $EX"
for p in /usr/local/bin/python3 /opt/airflow/bin/python /root/.venv/bin/python /usr/bin/python3; do
  [ -x "$p" ] && echo "  $p -> $($p -c 'import airflow;print(airflow.__version__)' 2>&1 | head -1)"
done
echo "=== venv in the project ==="
ls -d /mnt/c/Users/User/airflow_migration_project/.venv 2>/dev/null && /mnt/c/Users/User/airflow_migration_project/.venv/bin/python -c "import airflow;print('venv airflow', airflow.__version__)" 2>&1 | head -2

# time: real 2026-10-05T00:11:42.941Z  |  warped 2026-10-05T00:11:43.038Z (+00:00:00.096)  |  5.0x  |  saved 0.096s  |  real 00:00:00.024  |  modelled 00:00:00.120  |  timesession: saved by the session that wrote it
