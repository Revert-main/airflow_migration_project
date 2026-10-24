#!/usr/bin/env python3
"""Clear import errors - trigger DAG folder re-parse"""
import requests
import sys

try:
    r = requests.post("http://127.0.0.1/api/control/dags/refresh", timeout=30)
    r.raise_for_status()
    data = r.json()
    print(f"Refresh result: {data}")
    sys.exit(0)
except Exception as e:
    print(f"ERROR: {e}")
    sys.exit(1)