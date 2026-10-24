#!/usr/bin/env python3
"""Check DAG import errors"""
import requests
import sys

try:
    r = requests.get("http://127.0.0.1/api/control/import-errors", timeout=30)
    r.raise_for_status()
    data = r.json()
    errors = data.get('import_errors', [])
    print(f"Import errors: {len(errors)}")
    for e in errors:
        print(f"  {e.get('filename')}: {e.get('stacktrace', '').split(chr(10))[0] if e.get('stacktrace') else 'unknown'}")
    sys.exit(0)
except Exception as e:
    print(f"ERROR: {e}")
    sys.exit(1)