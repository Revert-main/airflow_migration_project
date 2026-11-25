"""Debug the gateway event stream: print every raw frame.

Run from WSL:
  /home/this-project/.venvs/airflow-migration-331/bin/python tools/gw_debug_stream.py
"""
import base64
import json
import sys
import threading
import time
import urllib.request
from pathlib import Path

BASE = "http://127.0.0.1:4096"
PW = Path("/mnt/c/ProgramData/whatisthis/opencode-gateway.pw")
tok = PW.read_text(encoding="ascii").strip()
auth = "Basic " + base64.b64encode(("opencode:" + tok).encode()).decode()

H = {"Authorization": auth, "Content-Type": "application/json"}

events = []


def reader():
    req = urllib.request.Request(BASE + "/api/event",
                                 headers=dict(H, accept="text/event-stream"))
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            print("SSE status:", resp.status, "ctype:", resp.headers.get("content-type"))
            for raw in resp:
                line = raw.decode("utf-8", "replace").rstrip()
                if not line:
                    continue
                print("FRAME:", line[:400], flush=True)
                if line.startswith("data:"):
                    try:
                        events.append(json.loads(line[5:].strip()))
                    except ValueError:
                        pass
                if len(events) > 400:
                    return
    except Exception as e:
        print("SSE ERROR:", type(e).__name__, e, flush=True)


th = threading.Thread(target=reader, daemon=True)
th.start()
time.sleep(3)

body = {"title": "debug-" + str(int(time.time())),
        "model": {"providerID": "opencode", "id": "mimo-v2.6-flash-free"},
        "location": {"directory": "F:/Users/User/airflow_migration_project"}}
req = urllib.request.Request(BASE + "/api/session", data=json.dumps(body).encode(),
                             headers=H, method="POST")
with urllib.request.urlopen(req, timeout=30) as r:
    made = json.loads(r.read())
sid = (made.get("data") or made).get("id")
print("session id:", sid)

req = urllib.request.Request(BASE + "/api/session/" + sid + "/prompt",
                             data=json.dumps({"text": "Reply with exactly one word: pong"}).encode(),
                             headers=H, method="POST")
with urllib.request.urlopen(req, timeout=30) as r:
    print("prompt status:", r.status, r.read()[:200])

time.sleep(45)
print("=== event types seen ===")
types = {}
for e in events:
    types[e.get("type")] = types.get(e.get("type"), 0) + 1
for k, v in sorted(types.items(), key=lambda kv: -kv[1]):
    print("  %-40s %d" % (k, v))
print("=== session-scoped events ===")
for e in events:
    d = e.get("data") or {}
    if d.get("sessionID") == sid:
        print(json.dumps(e)[:600])
