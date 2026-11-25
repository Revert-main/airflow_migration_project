#!/usr/bin/env python3
"""Portal health check - checks all portal endpoints and page-fix markers"""
import requests
import sys

endpoints = [
    ("tools/health", "Health"),
    ("api/control/overview", "Control Overview"),
    ("thiscode/health", "ThisCode Health"),
    ("thiscode/opencode/status", "ThisCode Sync Status"),
    ("/whoisthis", "WhoIsThis Page"),
    ("/control", "Control Page"),
]

print("=== Portal Health Check ===")
all_ok = True
for path, label in endpoints:
    try:
        r = requests.get(f"http://127.0.0.1{path}", timeout=10)
        status = "OK" if r.status_code == 200 else f"HTTP {r.status_code}"
        if r.status_code != 200:
            all_ok = False
        print(f"  {label}: {status}")
    except Exception as e:
        print(f"  {label}: ERROR - {e}")
        all_ok = False

# Check page-fix markers on whoisthis
try:
    r = requests.get("http://127.0.0.1/whoisthis", timeout=10)
    if r.status_code == 200:
        markers = ['ytfix', 'faders', 'photalfix', 'carfix', 'wtpanel']
        for m in markers:
            found = f'pagefix-{m}' in r.text or f'{m}:' in r.text
            print(f"  Marker {m}: {'FOUND' if found else 'MISSING'}")
            if not found:
                all_ok = False
except Exception as e:
    print(f"  Marker check: ERROR - {e}")
    all_ok = False

print(f"\nOverall: {'ALL OK' if all_ok else 'SOME ISSUES'}")
sys.exit(0 if all_ok else 1)

# time: real 2026-10-26T15:11:22.722Z  |  warped 2026-10-26T15:13:13.415Z (+00:01:50.694)  |  5.0x  |  saved 110.694s  |  real 00:00:55.346  |  modelled 00:02:46.040  |  timesession: saved by the session that wrote it
