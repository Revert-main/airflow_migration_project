#!/usr/bin/env bash
# Prints the current public Airflow URL (read from the file the tunnel publishes).
python3 - <<'PY'
import json, os
p = "/mnt/c/Users/User/airflow_migration_project/infinity_memory/airflow_url.json"
try:
    with open(p, encoding="utf-8") as f:
        print(json.load(f).get("url", ""))
except Exception as e:
    print("")
PY
