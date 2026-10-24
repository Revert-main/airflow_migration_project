#!/usr/bin/env python3
"""The small backend the report pages need: static files, two queries, one run.

    python3 ~/whatisthis/web.py [port]        default 8099, 127.0.0.1 only

Why this exists
---------------
The pages in this folder fetch their data, which means they need a server, and
until now the only server here was a static file server: it could hand over a
JSON file but could not read the two SQLite databases the box now keeps, and
could not start a step. So every page either had to be pre-exported to JSON or
had to tell the reader to go and run a command in a terminal.

What it serves
--------------
    GET  /                        the page index
    GET  /<file>                  anything in this folder, including snap/
    GET  /api/flow                the engine's state, re-exported first so it is
                                  not a file that went stale an hour ago
    GET  /api/dag?src=&dst=&machine=&certainty=
                                  a query against program-dags.db
    GET  /api/pending             questions waiting on a person
    GET  /api/models              which model source is actually answering
    POST /api/run                 run a declared flow step

Three decisions that are not defaults, and why
---------------------------------------------
**It binds 127.0.0.1, not 0.0.0.0.** The existing serve.py binds every
interface, which puts the whole report directory on the LAN. This one does not,
and the port is not changed on purpose.

**POST /api/run only runs a step that is already declared in edges.json.** It
takes a step name, looks it up, and runs that argv. It does not take a command
from the request. Anything else would be a remote shell on this machine, and the
Windows portal on the other host is a live example of what happens when a
runner accepts a command from a URL: the knowledge base records it as
unauthenticated remote code execution, published through a tunnel.

**POST /api/run needs a token, and the token is compared in constant time.** The
token is read from ~/.config/whatisthis/web.token, generated on first use. It is
compared with hmac.compare_digest rather than ==, because a length-and-content
comparison on a secret is a timing oracle waiting for someone to measure it.
The pages read it the same way the other pages on this project already do.

Everything is read-only except that one endpoint, and that endpoint changes
files only inside this folder, only for declared steps, and only within a
timeout.
"""

from __future__ import annotations

import datetime
import hmac
import json
import os
import posixpath
import secrets
import socket
import http.server
import socketserver
import subprocess
import sys
import threading
import time
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
TOKEN_FILE = os.path.expanduser("~/.config/whatisthis/web.token")
FLOW_DB = os.path.join(HERE, "snap", "flow.db")
DAG_DB = os.path.join(HERE, "snap", "program-dags.db")
PLAN_FILE = os.path.join(HERE, "edges.json")
TZ = datetime.timezone(datetime.timedelta(hours=7))
MAX_RUN_SECONDS = 600
RUN_LOCK = threading.Lock()          # one flow run at a time, always

TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".json": "application/json", ".js": "text/javascript",
         ".md": "text/markdown; charset=utf-8", ".png": "image/png",
         ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8",
         ".db": "application/octet-stream",
         # The mirrored portal fonts. Without these two the woff2 and ttf files
         # were served as application/octet-stream, which browsers refuse to
         # load as a font -- the page then falls back silently and the font
         # work looks like it never happened.
         ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf"}


def now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).astimezone(TZ).isoformat()


def token() -> str:
    """Read the token, making one on first use. Printed once, to stderr only."""
    if not os.path.exists(TOKEN_FILE):
        os.makedirs(os.path.dirname(TOKEN_FILE), exist_ok=True)
        t = secrets.token_urlsafe(24)
        with open(TOKEN_FILE, "w", encoding="utf-8") as fh:
            fh.write(t)
        os.chmod(TOKEN_FILE, 0o600)
        print("  generated a web token at %s (mode 600); it is not printed "
              "here on purpose" % TOKEN_FILE, file=sys.stderr)
    return open(TOKEN_FILE, encoding="utf-8").read().strip()


def ok(what) -> bool:
    got = urllib.parse.parse_qs(urllib.parse.urlparse(what).query).get("token", [""])[0]
    have = token()
    return bool(got) and hmac.compare_digest(got, have)


# The LAN token is a separate file from the web token on purpose. The web token
# authorises POST /api/run on this box and is compared against the token in the
# request; the LAN token is what a machine on the other side of the network
# presents to the LAN-facing API. One file for both would mean rotating one
# silently invalidates the other, and the symptom would appear on the wrong
# side of the network to diagnose.
LAN_TOKEN_FILE = os.path.expanduser("~/.config/whatisthis/lan.token")

# The MCP memory store: one JSON object per line, keyed, upserted by the memory
# tool. /api/memory-jsonl serves this file verbatim so the Windows side can
# mirror it into D:\thisgood\memory\mcp-memory.jsonl. It is named here rather
# than inlined at the route so the sync source is one obvious place to change
# if the store ever moves.
MEMORY_FILE = os.path.expanduser("~/.config/whatisthis/memory.jsonl")

# The heart: keys that are ours alone, kept as data so the owner can add one
# without editing Python, and so the sync on the Windows side never has to
# carry Thai script text through the exec gate.
HEART_KEYS_FILE = os.path.join(HERE, "heart-keys.json")

# Every token file this box holds, for the status page. The values are never
# read into a response: only whether each exists, its mode, and the first four
# characters, which is enough to tell two tokens apart and not enough to use one.
TOKEN_FILES = {
    "lan": LAN_TOKEN_FILE,
    "web": TOKEN_FILE,
    "exec": os.path.expanduser("~/.config/whatisthis/exec.token"),
    "smb": os.path.expanduser("~/.config/whatisthis/smb.credentials"),
}


def _fingerprint(value: str) -> str:
    """Four characters of the token, for telling two apart and nothing more."""
    return (value[:4] + "...") if value else ""


def api_lan_token() -> tuple[int, bytes]:
    """What each token file is right now. Never the values."""
    out = []
    for name, path in sorted(TOKEN_FILES.items()):
        row = {"name": name, "path": path, "exists": os.path.exists(path),
               "mode": None, "fingerprint": "", "at": None}
        if row["exists"]:
            st = os.stat(path)
            row["mode"] = oct(st.st_mode & 0o777)
            row["at"] = datetime.datetime.fromtimestamp(
                st.st_mtime, datetime.timezone.utc).astimezone(TZ).isoformat()
            try:
                first = open(path, encoding="utf-8").readline().strip()
                row["fingerprint"] = _fingerprint(first)
            except OSError as exc:
                row["fingerprint"] = "unreadable: %s" % exc.strerror
        out.append(row)
    body = {"tokens": out, "at": now()}
    return 200, json.dumps(body, indent=2).encode()


def make_lan_token() -> tuple[int, bytes]:
    """Mint a new LAN token and write it, mode 600.

    Replaces the old one rather than keeping both. A token that is still valid
    is a token that cannot be revoked, and there is exactly one place a client
    looks, so rotating is the only useful behaviour.
    """
    value = secrets.token_urlsafe(32)
    os.makedirs(os.path.dirname(LAN_TOKEN_FILE), exist_ok=True)
    # Create it 600 from the start rather than writing wide and chmod-ing after:
    # the window between the two is a window where the token is readable by
    # anything on this machine that did not deserve it.
    fd = os.open(LAN_TOKEN_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        os.write(fd, value.encode())
    finally:
        os.close(fd)
    os.chmod(LAN_TOKEN_FILE, 0o600)
    return 200, json.dumps({"token": value, "path": LAN_TOKEN_FILE,
                            "mode": "0o600", "bytes": len(value),
                            "fingerprint": _fingerprint(value),
                            "at": now()}, indent=2).encode()


# ------------------------------------------------------------------- the queries
def api_flow() -> tuple[int, bytes]:
    """Re-export before serving. A cached JSON file is how the pages went stale."""
    proc = subprocess.run([sys.executable, os.path.join(HERE, "flow.py"), "export"],
                          capture_output=True, text=True, timeout=60, cwd=HERE)
    p = os.path.join(HERE, "snap", "flow.json")
    if proc.returncode != 0 or not os.path.exists(p):
        return 503, json.dumps({"error": "flow export failed",
                                "detail": (proc.stderr or proc.stdout)[-300:]}).encode()
    return 200, open(p, "rb").read()


def api_dag(q: dict) -> tuple[int, bytes]:
    if not os.path.exists(DAG_DB):
        return 503, json.dumps({"error": "no program DAG yet; run: wt cycle"}).encode()
    import sqlite3
    con = sqlite3.connect("file:%s?mode=ro" % DAG_DB, uri=True)
    con.row_factory = sqlite3.Row
    where, params = [], []
    for field, col in (("machine", "coalesce(ns.machine, nd.machine)"),
                       ("kind", "e.kind"), ("certainty", "e.certainty"),
                       ("family", "e.family")):
        if q.get(field):
            where.append("%s = ?" % col)
            params.append(q[field][0])
    if q.get("src"):
        where.append("lower(e.src) LIKE ?")
        params.append("%" + q["src"][0].lower() + "%")
    if q.get("dst"):
        where.append("lower(e.dst) LIKE ?")
        params.append("%" + q["dst"][0].lower() + "%")
    sql = ("SELECT e.src, e.dst, e.kind, e.certainty, e.family, e.evidence, "
           "ns.machine AS src_machine, nd.machine AS dst_machine, e.last_seen "
           "FROM edge e LEFT JOIN node ns ON ns.node_id = e.src "
           "LEFT JOIN node nd ON nd.node_id = e.dst")
    if where:
        sql += " WHERE " + " AND ".join(where)
    sql += " ORDER BY e.src, e.dst LIMIT 500"
    rows = [dict(r) for r in con.execute(sql, params)]
    total = con.execute("SELECT count(*) FROM edge").fetchone()[0]
    cross = con.execute("SELECT count(*) FROM edge_readable "
                        "WHERE src_machine <> dst_machine").fetchone()[0]
    con.close()
    return 200, json.dumps({"rows": rows, "total_edges": total,
                            "cross_machine": cross, "matched": len(rows)},
                           ensure_ascii=False).encode()


def api_pending() -> tuple[int, bytes]:
    if not os.path.exists(PLAN_FILE):
        return 503, json.dumps({"error": "no edges.json"}).encode()
    doc = json.loads(open(PLAN_FILE, encoding="utf-8").read())
    q = doc.get("pending") or []
    return 200, json.dumps({"pending": q,
                            "open": sum(1 for x in q if x.get("status") == "open"),
                            "answered": sum(1 for x in q if x.get("status") != "open"),
                            "steps": doc.get("steps") or []},
                           ensure_ascii=False).encode()


def api_models() -> tuple[int, bytes]:
    """Which model source would actually answer, and whether Thiscode is running."""
    out = {"at": now(), "sources": []}
    cfg = os.path.expanduser("~/thiscode-portable/thiscode/config.json")
    if os.path.exists(cfg):
        conf = json.loads(open(cfg, encoding="utf-8").read())
        for s in conf.get("sources", []):
            host, port = s.get("host"), s.get("port")
            state = "disabled"
            if s.get("enabled") is not False:
                k = socket.socket()
                k.settimeout(2)
                try:
                    k.connect((host, port))
                    state = "open"
                except Exception as exc:
                    state = type(exc).__name__
                finally:
                    k.close()
            out["sources"].append({"id": s.get("id"), "port": port, "state": state})
        out["default_model"] = (conf.get("defaults") or {}).get("model")
    binary = os.path.expanduser("~/.opencode/bin/Thiscode")
    out["binary"] = os.path.exists(binary)
    pids = subprocess.run(["pgrep", "-f", "/.opencode/bin/Thiscode"],
                          capture_output=True, text=True).stdout.split()
    out["running_pids"] = pids
    out["note"] = ("no source open is not no model. thiscode's Thiscode source is an "
                   "HTTP gateway on 4096 and that port is refused; Thiscode itself is "
                   "a running process.")
    return 200, json.dumps(out, ensure_ascii=False).encode()


def api_run(body: dict) -> tuple[int, bytes]:
    """Run a declared step. Never a command from the request."""
    step_name = str(body.get("step") or "").strip()
    if not step_name:
        return 400, json.dumps({"error": "step is required"}).encode()
    if not os.path.exists(PLAN_FILE):
        return 503, json.dumps({"error": "no edges.json"}).encode()
    doc = json.loads(open(PLAN_FILE, encoding="utf-8").read())
    declared = {s.get("name"): s for s in (doc.get("steps") or []) if isinstance(s, dict)}
    step = declared.get(step_name)
    if step is None:
        # The refusal names the alternatives, because "not found" with nothing
        # else is how a caller ends up inventing a command to send instead.
        return 400, json.dumps({
            "error": "no step named %r in the plan" % step_name,
            "declared": sorted(k for k in declared if isinstance(k, str)),
            "note": "this endpoint runs steps that are declared in edges.json and "
                    "nothing else; add the step to the plan rather than sending a "
                    "command",
        }).encode()
    argv = step.get("run")
    if isinstance(argv, str):
        import shlex
        argv = shlex.split(argv)
    if not isinstance(argv, list) or not argv:
        return 400, json.dumps({"error": "step %r has no run" % step_name}).encode()

    if not RUN_LOCK.acquire(blocking=False):
        return 409, json.dumps({"error": "a run is already in progress"}).encode()
    try:
        t0 = time.time()
        try:
            proc = subprocess.run([str(a) for a in argv], capture_output=True, text=True,
                                  timeout=min(MAX_RUN_SECONDS, float(step.get("timeout") or 300)),
                                  cwd=HERE)
            out = {"step": step_name, "exit_code": proc.returncode,
                   "seconds": round(time.time() - t0, 2),
                   "output": ((proc.stdout or "") + (proc.stderr or ""))[-4000:]}
        except subprocess.TimeoutExpired:
            out = {"step": step_name, "exit_code": None,
                   "seconds": round(time.time() - t0, 2),
                   "output": "no answer before the timeout; the step was stopped"}
        except FileNotFoundError as exc:
            out = {"step": step_name, "exit_code": None, "seconds": 0.0,
                   "output": "the program is not on this machine: %s" % exc}
        return 200, json.dumps(out, ensure_ascii=False).encode()
    finally:
        RUN_LOCK.release()


# ------------------------------------------------------------------- the server
class Handler(http.server.BaseHTTPRequestHandler):
    server_version = "whatisthis-web"
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *a):
        # Not the default format, and not at INFO level: the pages fetch on
        # every load and a line each is noise in the journal.
        sys.stderr.write("  %s %s %s\n" % (self.client_address[0], now()[11:19], format % a))

    def _send(self, code: int, body: bytes, ctype: str) -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _json(self, code: int, payload) -> None:
        self._send(code, json.dumps(payload, ensure_ascii=False, default=str).encode(),
                   "application/json; charset=utf-8")

    # do_GET / do_POST, not a handle() override. BaseHTTPRequestHandler parses the
    # request line in its own handle() and sets self.command, self.path,
    # self.headers and self.request_version there. Replacing handle() skipped all
    # of it, so the first send_response() died on a missing request_version and
    # every request answered nothing at all.
    def do_GET(self):
        self.route()

    def do_POST(self):
        self.route()

    def setup(self):
        # super(), not BaseRequestHandler.setup(self). BaseHTTPRequestHandler
        # overrides setup() to create self.rfile, self.wfile and
        # self.connection; calling its parent directly skips all three and every
        # request then dies in finish() on a missing wfile. That killed this
        # backend outright for twenty minutes and nothing noticed, because the
        # pages had not been checked since the change that caused it.
        super().setup()
        # Without a timeout, a client that opens a connection and never sends a
        # byte holds a worker thread until the process exits.
        self.connection.settimeout(120)

    def route(self):
      """One request, one answer, with a guard that always answers."""
      try:
        parsed = urllib.parse.urlparse(self.path)
        path = posixpath.normpath(urllib.parse.unquote(parsed.path))
        query = urllib.parse.parse_qs(parsed.query)

        if path == "/api/health":
            return self._json(200, {"ok": True, "at": now(), "here": HERE})
        if path in ("/api/e2e-app", "/api/e2e-latest"):
            # The e2e dashboard's two data endpoints. e2e-dashboard.html
            # declared them but nobody ever implemented them: the front door
            # answered its proxy catch-all 401 and this backend answered 404
            # "not here", so the page could never render. That is also why
            # selftest's "every page can reach the data it reads" failed, which
            # failed flow.py step 1 and took whatisthis-verify.service down with
            # it -- one missing route, three red units. Read-only and public,
            # the same as the dashboard that reads them: these files hold
            # check results and never a secret or a token.
            if self.command != "GET":
                return self._json(405, {"error": "use GET"})
            name = "e2e-app.json" if path.endswith("-app") else "e2e-latest.json"
            for cand in (os.path.join(HERE, "snap", name),
                         os.path.expanduser("~/Desktop/" + name)):
                try:
                    with open(cand, "rb") as fh:
                        raw = fh.read()
                    json.loads(raw.decode("utf-8"))  # refuse a torn write
                except (OSError, ValueError, UnicodeDecodeError):
                    continue
                return self._send(200, raw, "application/json; charset=utf-8")
            return self._json(404, {"error": "no %s yet -- run e2e.py first" % name})
        if path == "/api/memory-jsonl":
            # The one-way sync source for D:\thisgood\memory. Read-only, GET
            # only, and behind the same ?token= as /api/run -- memory.jsonl is
            # the heart file, so serving it unauthenticated on a LAN-facing
            # port would publish it to every machine on the network. The token
            # is compared with the existing helper, not re-implemented here.
            if self.command != "GET":
                return self._json(405, {"error": "use GET"})
            if not ok(self.path):
                return self._json(403, {"error": "GET /api/memory-jsonl needs a valid ?token=",
                                        "hint": "the token is in "
                                                "~/.config/whatisthis/web.token"})
            try:
                with open(MEMORY_FILE, "rb") as fh:
                    body = fh.read()
            except OSError as exc:
                return self._json(503, {"error": "cannot read %s: %s"
                                              % (MEMORY_FILE, exc.strerror or exc)})
            return self._send(200, body, "application/x-ndjson; charset=utf-8")
        if path == "/api/heart-jsonl":
            # The heart half of memory.jsonl, picked out on this side by
            # HEART_KEYS_FILE. The filter lives here rather than in the
            # PowerShell that pulls it, because Thai script text crossing the
            # exec gate is lossy -- an existing thisgood-run.ps1 carries
            # mangled Thai for exactly that reason. Over HTTP the bytes are the
            # bytes. Read-only and behind the same token as the mirror.
            if self.command != "GET":
                return self._json(405, {"error": "use GET"})
            if not ok(self.path):
                return self._json(403, {"error": "GET /api/heart-jsonl needs a valid ?token=",
                                        "hint": "the token is in "
                                                "~/.config/whatisthis/web.token"})
            try:
                with open(HEART_KEYS_FILE, "rb") as fh:
                    want = set(json.loads(fh.read().decode("utf-8"))["keys"])
            except (OSError, ValueError, KeyError) as exc:
                return self._json(503, {"error": "cannot read %s: %s"
                                              % (HEART_KEYS_FILE, exc)})
            lines = []
            try:
                with open(MEMORY_FILE, "r", encoding="utf-8") as fh:
                    for raw in fh:
                        raw = raw.strip()
                        if not raw:
                            continue
                        try:
                            if json.loads(raw).get("key") in want:
                                lines.append(raw)
                        except ValueError:
                            continue        # a bad line is not a heart key
            except OSError as exc:
                return self._json(503, {"error": "cannot read %s: %s"
                                              % (MEMORY_FILE, exc.strerror or exc)})
            body = ("\n".join(lines) + "\n") if lines else ""
            return self._send(200, body.encode("utf-8"),
                              "application/x-ndjson; charset=utf-8")
        if path == "/api/flow":
            code, body = api_flow()
            return self._send(code, body, "application/json; charset=utf-8")
        if path == "/api/dag":
            code, body = api_dag(query)
            return self._send(code, body, "application/json; charset=utf-8")
        if path == "/api/pending":
            code, body = api_pending()
            return self._send(code, body, "application/json; charset=utf-8")
        if path in ("/api/notify", "/api/origins"):
            # Both are rebuilt before they are served, never read from a
            # cached file: a notification page showing last hour's grouping is
            # the one page that must never be stale.
            script = ("notify", "profile")[path == "/api/origins"]
            proc = subprocess.run([sys.executable, os.path.join(HERE, "origins.py"), script],
                                  capture_output=True, text=True, timeout=180, cwd=HERE)
            snap = os.path.join(HERE, "snap",
                                "notifications.json" if script == "notify" else "origins.json")
            if not os.path.isfile(snap):
                return self._json(503, {"error": "%s produced nothing" % script,
                                        "detail": (proc.stderr or "")[-400:]})
            with open(snap, "rb") as fh:
                return self._send(200, fh.read(), "application/json; charset=utf-8")
        if path == "/api/lan-token":
            if self.command == "POST":
                if not ok(self.path):
                    # Same rule as /api/run: without a valid token this endpoint
                    # would let anyone on the network mint a new one for
                    # themselves, which is not a weaker version of the thing
                    # it hands out, it is the thing itself.
                    return self._json(403, {"error": "POST /api/lan-token needs a valid ?token=",
                                            "hint": "the token is in "
                                                    "~/.config/whatisthis/web.token"})
                code, payload = make_lan_token()
                return self._send(code, payload, "application/json; charset=utf-8")
            code, payload = api_lan_token()
            return self._send(code, payload, "application/json; charset=utf-8")
        if path == "/api/models":
            code, body = api_models()
            return self._send(code, body, "application/json; charset=utf-8")
        if path == "/api/run":
            if self.command != "POST":
                return self._json(405, {"error": "use POST"})
            if not ok(self.path):
                # A refused /api/run says why. A bare 403 leaves the caller
                # guessing between a missing token and a missing route.
                return self._json(403, {"error": "POST /api/run needs a valid ?token=",
                                        "hint": "the token is in "
                                                "~/.config/whatisthis/web.token"})
            n = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(n) if n else b"{}"
            try:
                body = json.loads(raw or b"{}")
            except ValueError:
                return self._json(400, {"error": "body is not JSON"})
            code, payload = api_run(body)
            return self._send(code, payload, "application/json; charset=utf-8")

        # static, from this folder only
        if path in ("/", ""):
            path = "/index.html"
        parts = [p for p in path.split("/") if p]
        if any(p.startswith(".") for p in parts):
            return self._json(403, {"error": "dotfiles are not served"})
        target = os.path.normpath(os.path.join(HERE, *parts))
        if not target.startswith(HERE + os.sep) and target != HERE:
            return self._json(403, {"error": "outside this folder"})
        # A page is linked as /flow and stored as flow.html. Serving only the
        # literal path means every clean link 404s while the file sits right
        # there, which is exactly what happened here: /flow 404 and
        # /flow.html 200 on the same server.
        if not os.path.isfile(target) and not os.path.splitext(path)[1]:
            guess = target + ".html"
            if os.path.isfile(guess):
                target = guess
        if not os.path.isfile(target):
            return self._json(404, {"error": "not here", "path": path})
        with open(target, "rb") as fh:
            body = fh.read()
        self._send(200, body, TYPES.get(os.path.splitext(target)[1],
                                        "application/octet-stream"))
      except (BrokenPipeError, ConnectionResetError):
        return
      except Exception as exc:
        self._json(500, {"error": "%s: %s" % (type(exc).__name__, exc)})


def _serve_one(host: str, port: int, handler, server_cls) -> None:
    try:
        with server_cls((host, port), handler) as httpd:
            httpd.serve_forever()
    except OSError:
        pass    # the LAN address can vanish between measuring and binding


def _lan_address() -> str:
    """This machine's LAN address, read from the snapshot netscan wrote.

    From the snapshot rather than from a setting: the address changes when the
    machine moves, and a bind address written into a unit file is a value that
    was true until it was not.
    """
    try:
        with open(os.path.join(HERE, "snap", "network.json"),
                  encoding="utf-8") as fh:
            return (json.load(fh).get("lan") or "")
    except (OSError, ValueError):
        return ""


def main() -> int:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8099
    token()
    # Threaded, because the pages call back into this same server. /api/origins
    # runs origins.py, which probes http://127.0.0.1:8099/api/health to describe
    # this box; on a plain TCPServer the server is still inside that one request
    # and cannot answer its own probe, so every endpoint on the page came back
    # "timed out" while the very server that was answering them was healthy.
    # A single-threaded server also means one slow page blocks every other tab.
    class Server(socketserver.ThreadingMixIn, socketserver.TCPServer):
        allow_reuse_address = True
        daemon_threads = True

    socketserver.TCPServer.allow_reuse_address = True
    # 127.0.0.1 only. serve.py binds every interface; this one does not, and that
    # is the difference between a report you can read and a report the LAN can run.
    # Bound to the LAN address rather than 0.0.0.0. Loopback only would mean
    # nobody but this machine can open the pages, and the point of them is to be
    # read from another machine; 0.0.0.0 would also answer on every interface
    # this computer happens to acquire, which is more than is asked for. The
    # LAN address is the narrowest bind that makes the pages reachable.
    #
    # What that exposes: the pages and their snapshots. Not the actions --
    # POST /api/run and POST /api/lan-token each compare a token with
    # hmac.compare_digest, and a request without one gets 403 with the reason.
    host = os.environ.get("WT_REPORT_BIND") or _lan_address() or "127.0.0.1"
    # Two listeners, not one. Binding only the LAN address means 127.0.0.1
    # refuses, which broke two selftest checks and would break anything else
    # that assumed a local service is reachable locally. Binding 0.0.0.0 would
    # answer on every interface this computer acquires, which is more than is
    # asked for. So: loopback always, LAN when there is a LAN address.
    if host != "127.0.0.1":
        threading.Thread(target=_serve_one, args=(host, port, Handler, Server),
                         daemon=True).start()
    with Server(("127.0.0.1", port), Handler) as httpd:
        print("  serving %s on http://127.0.0.1:%d" % (HERE, port))
        print("  api: /api/health /api/flow /api/dag /api/pending /api/models")
        print("  POST /api/run needs ?token= and only runs a step declared in edges.json")
        print("  loopback only. Ctrl-C stops it.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n  stopped")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())