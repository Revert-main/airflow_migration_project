#!/usr/bin/env python3
"""Trigger DAG (opencode_config_sync)"""
import requests
import sys

try:
    r = requests.post("http://127.0.0.1/api/control/dag/opencode_config_sync/trigger", timeout=30)
    r.raise_for_status()
    data = r.json()
    print(f"Triggered: {data.get('dag_run', {}).get('dag_run_id')}")
    print(f"State: {data.get('dag_run', {}).get('state')}")
    sys.exit(0)
except Exception as e:
    print(f"ERROR: {e}")
    sys.exit(1)