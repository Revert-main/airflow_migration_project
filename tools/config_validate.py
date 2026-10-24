#!/usr/bin/env python3
"""Validate all configs"""
import json
import os
import sys

paths = [
    os.path.expanduser("~/.config/opencode/opencode.json"),
    "C:/Users/User/airflow_migration_project/chocolate_server/whatisthis/thiscode/config.json",
    "C:/Users/User/AppData/Local/whatisthis/thiscode/keys.json",
]

print("=== Config Validation ===")
all_ok = True
for p in paths:
    exists = os.path.exists(p)
    status = "OK" if exists else "MISSING"
    if not exists:
        all_ok = False
    print(f"  {p}: {status}")
    if exists:
        try:
            with open(p, 'r', encoding='utf-8') as f:
                json.load(f)
            print(f"    JSON: VALID")
        except json.JSONDecodeError as e:
            print(f"    JSON: INVALID - {e}")
            all_ok = False

print(f"\nOverall: {'ALL OK' if all_ok else 'SOME ISSUES'}")
sys.exit(0 if all_ok else 1)