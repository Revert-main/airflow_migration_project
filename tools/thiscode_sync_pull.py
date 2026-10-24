#!/usr/bin/env python3
"""opencode → ThisCode pull sync"""
import requests
import sys

try:
    r = requests.post("http://127.0.0.1/thiscode/opencode/sync/pull", timeout=60)
    r.raise_for_status()
    data = r.json()
    print(f"changed: {data.get('changed')}")
    print(f"model: {data.get('model')}")
    sys.exit(0)
except Exception as e:
    print(f"ERROR: {e}")
    sys.exit(1)