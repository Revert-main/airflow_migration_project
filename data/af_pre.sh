#!/bin/bash
set -u
D=/root/afbak
mkdir -p $D
pip3 freeze > $D/pip_freeze.txt 2>/dev/null
python3 -c 'import airflow; print(airflow.__version__)' > $D/ver.txt 2>&1
echo "BACKUP_LINES=$(wc -l < $D/pip_freeze.txt)"
echo "BEFORE=$(cat $D/ver.txt)"
echo "--- available ---"
pip3 index versions apache-airflow 2>&1 | head -2
echo "--- python ---"
python3 -V
apt-cache policy python3 2>/dev/null | head -2

# time: real 2026-10-05T00:11:31.373Z  |  warped 2026-10-05T00:11:31.411Z (+00:00:00.036)  |  5.0x  |  saved 0.036s  |  real 00:00:00.009  |  modelled 00:00:00.045  |  timesession: saved by the session that wrote it
