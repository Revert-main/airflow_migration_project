#!/usr/bin/env python3
"""ThisCode → opencode push sync"""
import requests
import sys

try:
    opts = {
        "model": True,
        "disabledProviders": True,
        "server": True,
        "shell": True,
        "permissions": True,
        "references": True,
        "memoryPaths": True,
    }
    r = requests.post("http://127.0.0.1/thiscode/opencode/sync/push", json=opts, timeout=60)
    r.raise_for_status()
    data = r.json()
    print(f"changed: {data.get('changed')}")
    print(f"changes: {data.get('changes')}")
    sys.exit(0)
except Exception as e:
    print(f"ERROR: {e}")
    sys.exit(1)