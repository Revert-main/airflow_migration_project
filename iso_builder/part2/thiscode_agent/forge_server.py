#!/usr/bin/env python3
"""
FORGE server — expose the self-verifying code bot over HTTP
============================================================

A thin HTTP wrapper around forge.Forge so the code-writing bot runs as a real
service instead of a one-shot CLI. Each POST /build spins up the verify loop and
returns the outcome. It is deliberately small; the engine lives in forge.py.

Endpoints:
    GET  /health          -> {"status":"ok","model":...}
    POST /build           -> {"request": "..."} runs the loop, returns result JSON
    POST /chat            -> {"message": "..."} conversational wrapper (builds a program)

This runs the same online brain (opencode run) and the same real verify loop.
No test mode: every request does a real generation + real execution.
"""
from __future__ import annotations

import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from forge import Brain, Forge, BRAIN_MODEL  # noqa: E402

_lock = threading.Lock()
_forge = None


def get_forge() -> Forge:
    global _forge
    with _lock:
        if _forge is None:
            _forge = Forge(Brain(model=BRAIN_MODEL), max_iters=4, timeout_s=60)
        return _forge


class Handler(BaseHTTPRequestHandler):
    server_version = "FORGE/1.0"

    def log_message(self, fmt, *args):  # quiet
        pass

    def _send(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            self._send({"status": "ok", "model": BRAIN_MODEL,
                        "engine": "self-verifying (write->run->repair)"})
        else:
            self._send({"error": "not found"}, 404)

    def do_POST(self):
        if self.path not in ("/build", "/chat"):
            self._send({"error": "not found"}, 404)
            return
        try:
            n = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(n) or b"{}")
        except Exception:
            self._send({"error": "bad json"}, 400)
            return

        request = (payload.get("request") or payload.get("message") or "").strip()
        if not request:
            self._send({"error": "empty request"}, 400)
            return

        logs: list[str] = []
        forge = get_forge()
        # run the real loop; capture progress lines
        result = forge.build(request, log=lambda s: logs.append(s))
        result["log"] = logs
        self._send(result)


def main(argv):
    port = 8095
    for i, a in enumerate(argv):
        if a == "--port" and i + 1 < len(argv):
            port = int(argv[i + 1])
    srv = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"FORGE server on :{port}  model={BRAIN_MODEL}")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main(sys.argv)
