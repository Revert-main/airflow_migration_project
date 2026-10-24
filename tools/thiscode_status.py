#!/usr/bin/env python3
"""ThisCode sync status check"""
import requests
import sys

try:
    r = requests.get("http://127.0.0.1/thiscode/opencode/status", timeout=30)
    r.raise_for_status()
    data = r.json()
    print(f"inSync: {data.get('inSync')}")
    print(f"ThisCode model: {data.get('thisCode', {}).get('model')}")
    print(f"opencode model: {data.get('opencode', {}).get('model')}")
    print(f"opencode disabledProviders: {data.get('opencode', {}).get('disabledProviders')}")
    sys.exit(0)
except Exception as e:
    print(f"ERROR: {e}")
    sys.exit(1)