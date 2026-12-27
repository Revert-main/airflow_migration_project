"""Which models can still answer on this gateway right now?

Free models share a quota, and when it runs out the gateway answers
`provider.free-limit` with HTTP 429 -- which used to look like "no answer at
all" because the client was waiting for `session.execution.succeeded` and the
run had ended in `session.execution.failed` instead.

    /home/this-project/.venvs/airflow-migration-331/bin/python tools/gw_model_probe.py
"""
import base64
import json
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

BASE = "http://127.0.0.1:4096"
tok = Path("/mnt/c/ProgramData/whatisthis/opencode-gateway.pw").read_text(encoding="ascii").strip()
auth = "Basic " + base64.b64encode(("opencode:" + tok).encode()).decode()
H = {"Authorization": auth, "Content-Type": "application/json"}

CANDIDATES = [
    "opencode/minimax-m3.1-flash-free",
    "opencode/mimo-v2.6-flash-free",
    "opencode/glm-5.3-flash-free",
    "opencode/inkling-2-small-free",
    "opencode/iceman-free",
    "opencode/beam-free",
    "opencode/flint-40b-free",
    "opencode/longcat-2.5-free",
    "opencode/deepseek-v4.1-flash-free",
    "opencode/nemotron-3.5-lightning-free",
]


def post(url, payload, method="POST"):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, headers=H, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        body = ""
        try:
            body = e.read().decode("utf-8", "replace")[:200]
        except Exception:
            pass
        return e.code, {"error": body}


def try_model(model, budget=70):
    events = []

    def reader():
        try:
            req = urllib.request.Request(BASE + "/api/event",
                                         headers=dict(H, accept="text/event-stream"))
            with urllib.request.urlopen(req, timeout=budget + 20) as resp:
                for raw in resp:
                    line = raw.decode("utf-8", "replace").strip()
                    if not line.startswith("data:"):
                        continue
                    try:
                        events.append(json.loads(line[5:].strip()))
                    except ValueError:
                        pass
                    if events and events[-1].get("type") in ("session.execution.succeeded",
                                                              "session.execution.failed"):
                        return
        except Exception:
            pass

    threading.Thread(target=reader, daemon=True).start()
    time.sleep(1.5)

    mid = model.split("/", 1)[1]
    st, made = post(BASE + "/api/session",
                    {"title": "probe-" + model, "model": {"providerID": "opencode", "id": mid},
                     "location": {"directory": "C:/Users/User/airflow_migration_project"}})
    if st != 200:
        return "HTTP %s %s" % (st, str(made)[:120])
    sid = (made.get("data") or made).get("id")
    if not sid:
        return "no session id"
    post(BASE + "/api/session/" + sid + "/prompt", {"text": "Reply with one word: pong"})

    deadline = time.time() + budget
    text = ""
    while time.time() < deadline:
        time.sleep(1.0)
        done = None
        for e in events:
            d = e.get("data") or {}
            if d.get("sessionID") != sid:
                continue
            t = e.get("type")
            if t == "session.text.delta" and isinstance(d.get("delta"), str):
                text += d["delta"]
            elif t == "session.text.ended" and isinstance(d.get("text"), str):
                text = d["text"]
            elif t in ("session.execution.succeeded", "session.execution.failed"):
                done = e
        if done:
            post(BASE + "/api/session/" + sid, None, method="DELETE")
            if done["type"] == "session.execution.succeeded":
                return "OK (%d chars): %s" % (len(text.strip()), text.strip()[:60])
            err = (done.get("data") or {}).get("error") or {}
            return "FAILED %s: %s" % (err.get("type", "?"), str(err.get("message", ""))[:90])
    post(BASE + "/api/session/" + sid, None, method="DELETE")
    return "TIMEOUT (no terminal event)"


if __name__ == "__main__":
    for m in CANDIDATES:
        r = try_model(m)
        print("%-42s %s" % (m, r), flush=True)
