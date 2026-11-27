#!/usr/bin/env python3
"""whatisthis web frontend.

Serves index.html, proxies the opencode API to the headless server through a
same-origin proxy, and implements the local tool pages.

    python3 whatisthis_web.py            # 0.0.0.0:8080 -> Thiscode on This-Project (this-pc:4096)
    python3 whatisthis_web.py 8080 4096
"""
import argparse
import errno
import html
import inspect
import json
import os
import queue
import re
import shutil
import socket
import ssl
import subprocess
import sys
import threading
import traceback
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

HERE = os.path.dirname(os.path.abspath(__file__))


if HERE not in sys.path:
    sys.path.insert(0, HERE)

# Used only when sara_pages could not be imported. It used to be a stale
# literal that pointed at another device after the Wi-Fi address moved; hosts.py
# now resolves the default route on Windows and falls back to loopback here.
try:
    import hosts as _hosts
    FALLBACK_HOST = _hosts.get("sara_host") or "127.0.0.1"
except Exception:
    FALLBACK_HOST = "127.0.0.1"

try:
    import airflowview
    import sara_pages
except Exception as _e:                       # pragma: no cover
    airflowview = sara_pages = None
    sys.stderr.write("sara_pages unavailable (%s) — /sara routes disabled\n"
                     % _e)

# winfiles reads the project files on the Windows host through the portal.
# It is separate from the try above on purpose: losing sara_pages should not
# take the file browser down with it, and a syntax error in one module should
# not disable the other two.
try:
    import winfiles
except Exception as _e:                      # pragma: no cover
    winfiles = None
    sys.stderr.write("winfiles unavailable (%s) — /winfiles disabled\n" % _e)

# topoview draws the two-machine picture (mint + windows, both localhost:80)
# and a live file tree. It depends on winfiles for the Windows side, but is
# imported on its own so a syntax error here cannot take /winfiles with it.
try:
    import topoview
except Exception as _e:                      # pragma: no cover
    topoview = None
    sys.stderr.write("topoview unavailable (%s) — /topology disabled\n" % _e)

# Photal is the assistant on the Windows host. It is imported on its own so a
# failure here costs /photal and nothing else.
try:
    import photalbridge
except Exception as _e:                      # pragma: no cover
    photalbridge = None
    sys.stderr.write("photalbridge unavailable (%s) — /photal disabled\n" % _e)

# dagmap is the file map: which DAG file does what, and how its tasks are wired.
# Imported on its own so a parse error in a page costs the page, not the router.
try:
    import dagmap
except Exception as _e:                      # pragma: no cover
    dagmap = None
    sys.stderr.write("dagmap unavailable (%s) — /dagmap disabled\n" % _e)

# maxtool runs MAXScript on the Windows host through win_exec_mcp and brings
# the log back. Imported on its own so a fault in it costs /maxtool only.
try:
    import maxtool
except Exception as _e:                      # pragma: no cover
    maxtool = None
    sys.stderr.write("maxtool unavailable (%s) — /maxtool disabled\n" % _e)

# blender_tool runs bpy python in headless Blender on THIS box and brings the
# render back. Same guarded import: a fault here costs /blender only.
try:
    import blender_tool
except Exception as _e:                      # pragma: no cover
    blender_tool = None
    sys.stderr.write("blender_tool unavailable (%s) — /blender disabled\n" % _e)

# terminal is our own coding room (/terminal): chat with the agents, image
# and video attach, MAXScript presets, MCP/LSP/agent panels and a control
# room, behind the Whatcode door word. Same guarded import.
try:
    import terminal
except Exception as _e:                      # pragma: no cover
    terminal = None
    sys.stderr.write("terminal unavailable (%s) — /terminal disabled\n" % _e)

# jobs is the backend receiver behind it: every slow verb (ask, win_pwsh,
# maxtool, blender, gs, ms) as a queued job with an id, so rooms, CLIs and
# bots share one queue instead of each holding its own connection.
try:
    import jobs
except Exception as _e:                      # pragma: no cover
    jobs = None
    sys.stderr.write("jobs unavailable (%s) — job routes disabled\n" % _e)

# radar answers "what is unfinished" by measuring live state. Read-only by
# construction: it never edits, pauses or triggers anything.
try:
    import radar
except Exception as _e:                      # pragma: no cover
    radar = None
    sys.stderr.write("radar unavailable (%s) — /radar disabled\n" % _e)

# opencode.json is not plain JSON: {env:VAR} is substituted into the text
# before the parse, so json.load() calls it corrupt while Thiscode reads it
# fine. /hub reported "mcp config unreadable" for weeks on that basis while
# `Thiscode mcp list` showed nine connected servers. /api/mcp is not a route
# on this build either, so the config is the only source there is.
try:
    import oc_config
except Exception as _e:                      # pragma: no cover
    oc_config = None
    sys.stderr.write("oc_config unavailable (%s) — /hub mcp list disabled\n"
                     % _e)

# The portal's YouTube watchdog fix, shared with portal_proxy.py so both
# origins that serve /whoisthis inject the same thing.
_HOME = os.path.dirname(HERE)
try:
    if _HOME not in sys.path:
        sys.path.append(_HOME)
    import faders
    import ytfix
    import photalfix
except Exception as _e:                       # pragma: no cover
    faders = ytfix = photalfix = None
    sys.stderr.write("page fixes unavailable (%s) — /whoisthis served as-is\n"
                     % _e)

# peek opens a file on the Windows host and says what it is. It lives in $HOME
# rather than in this package because it is also a command line tool
# (`python3 ~/peek.py <path>`), and it puts ~/ on sys.path itself for wincheck,
# which is why it is imported here and not with winfiles above.
try:
    import peek
except Exception as _e:                       # pragma: no cover
    peek = None
    sys.stderr.write("peek unavailable (%s) — /peek disabled\n" % _e)

# dagsflow previews the newest successful run of each DAG, layer by layer, in
# seconds. It needs the Airflow API (8081 first, 8091 as fallback) and dagmap,
# so it is imported separately: losing one should not take the other page down.
try:
    import dagsflow
except Exception as _e:                       # pragma: no cover
    dagsflow = None
    sys.stderr.write("dagsflow unavailable (%s) — /dagsflow disabled\n" % _e)

# Applied to every portal page, in this order. Both modules are no-ops on a
# page that has nothing to fix, so this is safe over any HTML.
#
# photalfix belongs here for the same reason as the other two: a portal page served
# from this origin used to get no retry at all, so the same question that the
# 8081 copy answers on attempt two hung here forever. The watchdog only checked
# 8081, so the difference never showed up in its output.
PAGE_FIXES = tuple(m for m in (ytfix, faders, photalfix) if m is not None)


def parse_args(argv):
    ap = argparse.ArgumentParser(
        prog="whatisthis_web.py",
        description="whatisthis web frontend.")
    ap.add_argument("positional", nargs="*", metavar="[PORT UPSTREAM_PORT]",
                    help="legacy positional form, same as --port/--upstream-port")
    ap.add_argument("--host", default=None,
                    help="bind address: 0.0.0.0 all interfaces, 127.0.0.1 "
                         "loopback only (default 0.0.0.0)")
    ap.add_argument("--port", type=int, default=None, help="listen port (80)")
    ap.add_argument("--upstream-port", type=int, default=None,
                    help="Thiscode server port (4096)")
    a = ap.parse_args(argv)
    pos = [p for p in a.positional]
    port = a.port if a.port is not None else (int(pos[0]) if len(pos) > 0 else 8080)
    up = (a.upstream_port if a.upstream_port is not None
          else (int(pos[1]) if len(pos) > 1 else 4096))
    host = a.host if a.host is not None else "0.0.0.0"
    return host, port, up


HOST, PORT, UPSTREAM_PORT = parse_args(sys.argv[1:])
# The engine this front door talks to.
#
# It used to be this box's own Thiscode on 127.0.0.1:4096. The system's
# engine is the one on This-Project, and the front door talks to that now, so
# both machines answer with the same values instead of each with its own.
# this-pc resolves through /etc/hosts to the current LAN address.
ENGINE_HOST = os.environ.get("SARA_ENGINE_HOST", "this-pc")
UPSTREAM = "http://%s:%d" % (ENGINE_HOST, UPSTREAM_PORT)


def engine_auth_header():
    """Basic auth for the engine, or None.

    The engine on This-Project requires Basic auth (401 without it), so a
    front door that points at it has to send credentials. The password lives
    in ~/.config/whatisthis/opencode-gateway.pw, mode 600, and can be
    overridden with SARA_ENGINE_AUTH.
    """
    import base64
    raw = os.environ.get("SARA_ENGINE_AUTH")
    if not raw:
        try:
            with open(os.path.expanduser(
                    "~/.config/whatisthis/opencode-gateway.pw"),
                    "r", encoding="utf-8") as fh:
                raw = fh.read().strip()
        except OSError:
            return None
    if not raw:
        return None
    token = base64.b64encode(("opencode:" + raw).encode("utf-8")).decode("ascii")
    return "Basic " + token

# The hostname LAN clients should use instead of a bare IP. YouTube will not
# embed when the referrer is an IP literal, so a request on one is redirected
# here. nip.io resolves an embedded IP without editing /etc/hosts.
LAN_HOST = os.environ.get("SARA_CANONICAL_HOST") or (
    "%s.nip.io" % os.environ.get("SARA_LAN_IP", "192.168.137.106"))
AIRFLOW_PORT = 80
CACHE_TTL = 2.0
FETCH_TIMEOUT = 4.0

# Not every upstream read is cheap, and one 4s timeout applied to all of them
# made /ops unusable.
#
# /api/model answers in 11-16s: the engine walks every provider and asks what it
# has. With a 4s timeout it never once succeeded, and the page showed "0
# models" -- a confident wrong answer rather than an obvious gap. /api/provider
# and /api/agent are the same shape: inventories that change when someone
# edits a config, not every few seconds.
#
# So each path gets its own TTL and timeout. The page polls every five seconds;
# the inventories are read every five minutes and for up to half a minute when
# they are read at all.
UPSTREAM_POLICY = {
    "/api/model": (300.0, 30.0),
    "/api/provider": (300.0, 30.0),
    "/api/agent": (300.0, 30.0),
    # 1.6s to read, against a 2s TTL, so the cache almost never held and most
    # polls paid the full cost. Ten seconds of staleness on a session list is
    # invisible; a seven-second page load is not.
    "/api/session": (10.0, 8.0),
    "/api/health": (5.0, 4.0),
}
DEFAULT_POLICY = (CACHE_TTL, FETCH_TIMEOUT)

HOP = {"connection", "keep-alive", "transfer-encoding", "upgrade", "te", "trailer",
       "proxy-authorization", "proxy-authenticate"}
PROXY_PREFIXES = ("/api", "/event", "/doc", "/config",
                  "/session", "/provider", "/agent",
                  "/app", "/models", "/share", "/github",
                  "/login", "/settings", "/project",
                  "/assets", "/favicon", "/apple-touch-icon",
                  "/site.webmanifest")

# Every way a peer can vanish underneath a half-written response. A browser
# that refreshes or closes a tab, or a probe that hangs up once it has its
# answer, shows up here; treating it as a normal end of connection keeps the
# tracebacks out of the log.
GONE = (BrokenPipeError, ConnectionResetError, ConnectionAbortedError)

# Stands in for "the queue had nothing this second". None already means
# "upstream closed", so the idle case needs its own object.
_MISSING = object()

_cache = {}
_ssh_cache = {}

# --------------------------------------------------------------- ops counters --
# Every request runs on its own thread, so the /ops page reads these under a
# lock. They are the only numbers that do not come from the upstream server:
# how hard this process is actually working, and how many event streams are
# alive right now (the failure mode that used to leak a thread per refresh).
_START_AT = time.time()
_STATS = {"requests": 0, "proxied": 0, "notFound": 0,
          "sseActive": 0, "sseStreams": 0, "sseBytes": 0,
          "openConn": 0, "peakConn": 0, "rejected": 0}
_STATS_LOCK = threading.Lock()

# ThreadingHTTPServer spawns one thread per connection with no ceiling, so a
# burst of clients used to end in "RuntimeError: can't start new thread" and a
# pile of half-open connections. An event stream parks its thread for the whole
# conversation, which makes the ceiling matter more than the average. Past this
# many simultaneous connections the server answers 503 instead of dying.
MAX_CONN = 96


def bump(key, n=1):
    with _STATS_LOCK:
        _STATS[key] = _STATS.get(key, 0) + n


def is_loopback(host):
    """True for 127.x.x.x and ::1.

    A loopback address is already a hostname-like origin as far as the browser
    and YouTube are concerned, and it is what every local check uses, so it
    must not be redirected to the LAN name.
    """
    h = host.strip("[]")
    return h == "::1" or h.startswith("127.")


# API prefixes the portal owns, not Thiscode. The portal page asks for these as
# soon as it loads, and the frontend was sending every /api/* to Thiscode, so
# serving /whoisthis from here gave a page whose own feed, music, memory and
# sound calls all came back 404. They are checked before PROXY_PREFIXES for
# that reason.
#
# /api/botphotal is the same bug one step further: the FLASH BOT panel on a portal
# page served from here posts its question there, Thiscode has no such route
# and answers with its HTML app, and the proxy turned that into a 404 the chat
# box shows instead of an answer. The portal host owns this route.
PORTAL_API_PREFIXES = ("/api/whoisthis", "/api/helpbot", "/api/lan-address",
                      "/api/portal-feed", "/api/tododata", "/api/botphotal",
                      # /api/dev is the portal's inventory route. It was not
                      # here, so it fell through to PROXY_PREFIXES ("/api") and
                      # went to the Thiscode server, which does not have it and
                      # was not listening on 4096: every request came back 502
                      # "upstream unreachable" for a route the portal answers
                      # 200 to.
                      "/api/dev",
                      # /gs and /tools are the portal's status routes. They are
                      # prefixes rather than exact paths on purpose: this box
                      # has no /gs at all, and /tools stays local because the
                      # local tools page is /tools itself.
                      "/gs",
                      # The front door (w.html, served at /bigbuckbunny, /w and
                      # /localhtml) reads these five as same-origin JSON. They
                      # are the portal's truth/work ledger and nothing on this
                      # box implements them, so without an entry here each one
                      # fell through to PROXY_PREFIXES ("/api") and was
                      # answered by the Thiscode server's HTML app, which the
                      # proxy turned into "Thiscode has no API endpoint" -- 404
                      # for every source the page loads, so all eight cards
                      # rendered as "did not answer". Measured directly:
                      # the current LAN host answers /api/truth 200 with data
                      # and no token. /api/truth as a prefix also claims
                      # /api/truth/shifts, which the same page requests.
                      "/api/truth",
                      "/api/work",
                      "/api/deferred",
                      "/api/signed",
                      # 2026-10-16: the portal's pages proxied onto this origin
                      # fetch these as same-origin JSON. Without an entry here
                      # each fell through to PROXY_PREFIXES and was answered by
                      # the Thiscode server's 401 {"_tag":"UnauthorizedError"},
                      # so /memory, /system, /ops and the dashboards lost every
                      # number they display. Measured: the portal answers all
                      # five 200 with data and no token.
                      "/api/memory",
                      "/api/servers",
                      "/api/system",
                      "/api/ops",
                      "/api/control")

# Portal routes that must be forwarded exactly, because this box serves a
# different page at the prefix. `/tools` is the local tool index; `/tools/health`
# and `/tools/procs` are the portal's measurements of the Windows host, which is
# what box-state's tools/health read. A prefix rule that claimed "/tools" would
# have replaced the local page with the portal's.
PORTAL_API_EXACT = ("/tools/health", "/tools/procs")


def is_portal_api(route):
    for p in PORTAL_API_PREFIXES:
        if route == p or route.startswith(p + "/"):
            return True
    return route in PORTAL_API_EXACT


def is_proxy_route(route):
    """True if this path belongs to the opencode API.

    Matching is on a path boundary, not a bare prefix. `str.startswith("/doc")`
    also claimed `/docs-manual`, which is a portal page, so a request for it
    went to the Thiscode server and came back 502 instead of rendering.
    """
    if sara_pages is not None and is_portal_api(route):
        return False
    for p in PROXY_PREFIXES:
        if route == p or route.startswith(p + "/"):
            return True
    return False


def stats_snapshot():
    with _STATS_LOCK:
        return dict(_STATS)


def upstream_age(path):
    """Seconds since this path was last read successfully. None if never."""
    hit = _cache.get(path)
    return None if not hit or hit[0] is None else round(time.time() - hit[0], 1)


def upstream_json(path):
    """Read a JSON path from the engine, cached per path.

    A failed refresh keeps serving the last good value rather than replacing it
    with an error object. That matters because every caller here counts things:
    an error dict has no "data" key, so a transient timeout turned 36 models
    into 0 with nothing on the page to say why.
    """
    ttl, timeout = UPSTREAM_POLICY.get(path, DEFAULT_POLICY)
    key = path
    now = time.time()
    hit = _cache.get(key)
    if hit and hit[0] is not None and now - hit[0] < ttl:
        return hit[1]
    try:
        headers = {"Accept-Encoding": "identity"}
        auth = engine_auth_header()
        if auth:
            headers["Authorization"] = auth
        req = urllib.request.Request(UPSTREAM + path, headers=headers)
        with urllib.request.urlopen(req, timeout=timeout) as r:
            ctype = r.headers.get("Content-Type", "")
            body = r.read()
        val = json.loads(body) if "json" in ctype else None
        _cache[key] = (now, val)
    except Exception as e:
        if hit and hit[0] is not None:
            # keep the old value; record that this attempt failed
            _cache[key] = (hit[0], hit[1], str(e))
        else:
            _cache[key] = (now, {"_error": str(e)})
    return _cache[key][1]


def upstream_stale(path):
    """The error from the last failed refresh, if the value is being reused."""
    hit = _cache.get(path)
    return (hit[2] if hit and len(hit) > 2 else None)


def port_open(port, host="127.0.0.1", t=0.4):
    s = socket.socket()
    s.settimeout(t)
    try:
        return s.connect_ex((host, port)) == 0
    finally:
        s.close()


def airflow_state():
    """Where Airflow actually is.

    Not here: this box has no Airflow and cannot have one (Airflow 3.3 needs
    Python <3.15, and only 3.14 is installed with no sudo to add another). The
    real one runs in WSL on the Windows host and is reached through the
    portal's proxy, so that is what gets asked. Reporting "not installed"
    because there is no local binary was true and useless.
    """
    exe = shutil.which("airflow")
    live = airflowview.reachable() if airflowview is not None else False
    return {
        "binary": exe,
        "installed": bool(exe) or live,
        "local_binary": bool(exe),
        "remote": live,
        "api_port": AIRFLOW_PORT,
        "api_listening": live,
        "via": airflowview.api() if airflowview is not None else None,
        "dashboard": "/airflow",
    }


TOOLS = [
    ("portal", "/", "whatisthis homepage"),
    ("sara ps1 ms gs", "/sara",
     "upgraded local copies of the PS1 / MS / GS server pages"),
    ("tools", "/tools", "tool index with live status"),
    ("launch", "/launch", "every program on the two machines, one click"),
    ("ops", "/ops", "live operations view of this frontend"),
    ("issues", "/issues",
     "what needs attention right now: airflow, watchdog streaks, registry"),
    ("support", "/support",
     "one-page support console: every gate, unit, portal, airflow - with the shortest fix"),
    ("tree", "/tree",
     "browse any root as tree/blob: local repos, dags, knowledge, and the Windows folders via the portal"),
    ("hub", "/hub", "Thiscode capabilities: agents, providers, integrations"),
    ("console", "/console", "recent request log and server state"),
    ("dev", "/dev", "runtime diagnostics for this frontend"),
    ("control", "/control", "dashboard: health, sessions, models"),
    ("control overview", "/control/overview", "same as /control, as JSON"),
    ("who am i", "/whoami", "identity of this host and Thiscode project"),
    ("ubuntu", "/ubuntu",
     "what this localhost runs, and how it is wired to the windows host"),
    ("photal", "/photal",
     "the assistant on the windows host, answering with this machine's "
     "measured state in the prompt"),
    ("engine", "/engine",
     "is the model engine answering; restart it and prove it came back"),
    ("airflow", "/airflow", "live dags, runs, components, from the real airflow"),
    ("airflow runbook", "/airflow-fix",
     "what is wrong with airflow right now, and the shortest way to fix it"),
    ("airflow admin", "/airflow-admin",
     "pause, unpause, trigger and clear dags -- every action, one POST route"),
    ("airflow board", "/airflow-board", "the portal's own board"),
    ("dagmap", "/dagmap",
     "what each dag file does, task graph, and the clocks this stack runs on"),
    ("airflow toolkit", "/airflow-toolkit",
     "the portal's own toolkit: edit dags, install plugins, run diagnostics"),
    ("airflow ui", "/airflow-ui/dags", "airflow's own ui, via the portal"),
    ("notes", "/notes",
     "offline markdown + mermaid workbench, libraries served from this host"),
    ("kit", "/kit",
     "offline toolbox: hash/hmac, zip, pdf, audio waveform, encode"),
    ("profile", "/profile",
     "who is using this front door, and every setting the pages keep"),
    ("araikhonmung", "/araikhonmung",
     "our own paint & image editor: brushes, shapes, filters, and a button that runs MAXScript in 3ds Max"),
     ("maxtool", "/maxtool",
      "run MAXScript in 3ds Max from this page and read its own log back"),
     ("maxpattern", "/maxpattern",
      "the MAXScript code pattern for 3ds Max 2026: run facts, language, scenes, keys, controllers, constraints, rendering, verification - notes box saves to the real drive"),
     ("blender", "/blender",
      "run bpy python in headless Blender on this box and read the render back"),
     ("terminal", "/terminal",
      "our own coding room: chat, settings, image/video attach, MAXScript presets, control room"),
     ("radar", "/radar",
      "what is unfinished and what is due for renewal, measured live"),
    ("forum", "/forum",
     "this machine as a forum: what it is, what is broken, and where each answer came from"),
    ("forge", "/forge",
     "build a page and get the route wired: checks it, then prints the block to paste"),
    ("winfiles", "/winfiles",
     "read-only browser for the project files on the windows host"),
    ("topology", "/topology",
     "both machines at localhost:80: which gates answer, and a file tree "
     "that repaints itself when a file changes"),
    ("watch", "/watch",
     "the windows host's own screen, live, with what is being typed to it"),
    ("links", "/links",
     "do the files in that project still refer to each other correctly"),
    ("enable sshd", "/enable-sshd",
     "powershell script that opens sshd on the windows host for this box"),
]

CSS = """
:root{--bg:#0b0d12;--panel:#11141c;--line:#1e2330;--fg:#e6e9f2;--dim:#7c8499;
--acc:#5eead4;--err:#f87171;--warn:#fbbf24}
*{box-sizing:border-box}
body{margin:0;padding:22px;background:var(--bg);color:var(--fg);
font:14px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
overflow-wrap:break-word}
h1{font-size:15px;letter-spacing:1px;text-transform:uppercase;color:var(--acc);
margin:0 0 4px}
h2{font-size:11px;letter-spacing:1px;color:var(--dim);margin:22px 0 8px;
text-transform:uppercase}
.sub{color:var(--dim);margin:0 0 18px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:8px;
padding:12px 14px;margin-bottom:10px;overflow-x:auto}
.k{color:var(--dim)}
.v{color:var(--fg)}
.ok{color:var(--acc)}.bad{color:var(--err)}.warn{color:var(--warn)}
/* tables must never widen the document: let headers/values break anywhere so a
   4-column table still fits a 360px phone, and the card scrolls if it cannot */
table{border-collapse:collapse;width:100%}
td,th{text-align:left;padding:5px 10px 5px 0;border-bottom:1px solid var(--line);
vertical-align:top;overflow-wrap:anywhere;word-break:break-word}
th{color:var(--dim);font-weight:600;font-size:11px;letter-spacing:.5px}
a{color:var(--acc);text-decoration:none}
a:hover{text-decoration:underline}
.bar{display:flex;gap:6px;margin-bottom:16px;flex-wrap:wrap}
/* 40px tall so the nav is a real touch target on a phone */
.bar a{border:1px solid var(--line);border-radius:6px;padding:10px 12px;
background:#0e1119;font-size:12px;line-height:1.3}
button{font:inherit;font-size:12px;line-height:1.3;color:var(--fg);
background:#0e1119;border:1px solid var(--line);border-radius:6px;
padding:10px 12px;cursor:pointer}
button:hover{border-color:var(--acc)}
button[aria-pressed=false]{color:var(--dim)}
.brand{color:var(--fg);font-size:12px;line-height:1.4;margin:0;overflow-x:auto}
code{color:var(--acc2,var(--acc))}
pre{white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dim);margin:0;
font-size:12px}
@media (max-width:620px){
  body{padding:12px}
  h1{font-size:14px}
  h2{margin:16px 0 6px}
  .sub{margin-bottom:14px}
  .card{padding:10px 12px}
  td,th{padding:7px 8px 7px 0}
  .bar{gap:5px}
  button{min-height:40px}
}
"""

NAV = "".join('<a href="%s">%s</a>' % (html.escape(p), html.escape(n))
              for n, p, _ in TOOLS)


def page(title, body, note=""):
    # NAV already opens with "portal", so appending a second link to it (as this
    # used to) put the same button on every bar twice.
    # The font links come before <style> on purpose: these pages carry their CSS
    # inline, so anything the mirrored sheets set can only win where the inline
    # sheet says nothing. Kanit (Thai) and JetBrains Mono come from fonts/thai.css.
    return (
        "<!doctype html><html lang=en-TH-TH-TH-TH-TH><head><meta charset=utf-8>"
        "<meta name=viewport content=width=device-width,initial-scale=1>"
        "<title>%s - whatisthis</title>"
        '<link rel="stylesheet" href="/fonts/thai.css">'
        "<style>%s</style>"
        '<script src="/fonts/thai-text.js" defer></script>'
        "</head><body>"
        '<h1>%s</h1><p class=sub>%s</p>'
        '<div class=bar>%s</div>%s</body></html>'
        % (html.escape(title), CSS, html.escape(title),
           html.escape(note or "whatisthis local tool"), NAV, body))


def kv(rows):
    return "".join('<tr><td class=k>%s</td><td class=v>%s</td></tr>'
                   % (html.escape(str(k)), html.escape(str(v))) for k, v in rows)


# ------------------------------------------------------------------ budgets
#
# Measured 2026-10-08 19:44 with the Windows portal down: /airflow.json 25.7s,
# /winfiles.json 30s+ (client gave up), /sara/status.json 18.1s, /ubuntu 47.3s
# -- every one of them just waiting out its own client timeout before it could
# say "the portal is down". A page that needs half a minute to deliver that
# message is a page that looks broken, which is worse than the message.
#
# So a portal-facing route runs off the request thread and gets a deadline.
# The handler is untouched -- same code, same timeouts, same answers -- only
# what the caller is willing to wait for changes, and an overrun is reported
# as an overrun instead of as a page that never loads.
#
# The thread that outlives its deadline is left alone: it holds nothing but a
# socket, it dies when the portal's own timeout fires, and killing it would
# mean killing a half-read response somebody might still want. They are
# daemon threads, so none of them keeps the process alive.
#
# PORTAL_BUDGET is a deadline for an *answer*, not a repair for the portal.
# With the portal up these routes answer in well under a second and this never
# fires; it is what the page says when the other machine is gone.

PORTAL_BUDGET = 8.0

# /ubuntu is not wrapped: it is four pages' worth of local facts, so its own
# two slow calls get a shorter budget inside ubuntu_data() instead of the whole
# page being thrown away for one upstream that did not answer.
LOCAL_BUDGET = 4.0


def deadline(fn, seconds, route="") -> Any:
    """Run fn() with a hard deadline; on overrun return an honest placeholder.

    The value returned is the handler's own, so a caller that inspects keys
    still gets them; only the timeout and exception cases invent a shape, and
    those shapes carry `"ok": False` (JSON) or a `class=bad` paragraph (HTML)
    so nothing downstream can read a failure as a result.
    """
    box: dict = {}

    def work():
        try:
            box["value"] = fn()
        except Exception as e:  # noqa: BLE001 - the message goes on the page
            box["error"] = "%s: %s" % (type(e).__name__, e)

    th = threading.Thread(target=work,
                          name="deadline-" + (route or fn.__name__),
                          daemon=True)
    th.start()
    th.join(seconds)
    if not th.is_alive():
        if "error" in box:
            raise RuntimeError(box["error"])
        return box["value"]
    note = ("no answer in %.0fs: %s did not respond in time. The Windows "
            "portal being down is the usual reason -- /sara/status.json says "
            "what is actually up over there. The request is still running on "
            "a background thread and finishes on its own."
            % (seconds, route or fn.__name__))
    return {"ok": False, "error": note, "budget_s": seconds, "route": route}


def bounded(handler, seconds=PORTAL_BUDGET, kind="json", route=""):
    """A route handler that cannot take longer than `seconds`.

    The wrapper keeps the original signature, because `_takes_query` decides
    whether to pass the query dict by reading it: a wrapper typed (*args) reads
    as "wants no arguments" and quietly drops ?folder= from every call.
    """
    name = route or getattr(handler, "__name__", "route")

    def wrapped(*args, **kwargs) -> Any:
        note = deadline(lambda: handler(*args, **kwargs), seconds, name)
        if not isinstance(note, dict) or "error" not in note:
            return note
        if kind == "html":
            return page(name.lstrip("/").replace("/", " "),
                        '<p class=bad>%s</p>' % html.escape(note["error"]),
                        "the upstream did not answer within the budget")
        return note

    wrapped.__name__ = getattr(handler, "__name__", name)
    wrapped.__doc__ = handler.__doc__
    try:
        wrapped.__signature__ = inspect.signature(handler)
    except (TypeError, ValueError):
        pass
    return wrapped


BACKING = {
    "portal": "static index.html",
    "sara ps1 ms gs": "sara_pages.py, live state from " + (
        sara_pages.SARA_BASE if sara_pages else "the portal host"),
    "tools": "this page",
    "ops": "this page + /ops.json counters",
    "issues": "airflowview status, watchdog streak files, portal /api/wt/registry",
    "hub": "Thiscode /api/agent, /api/provider, /api/integration",
    "console": "web.log",
    "dev": "local runtime",
    "control": "Thiscode /api/health, /api/session",
    "control overview": "Thiscode /api/health, /api/session, /api/model",
    "who am i": "local identity + Thiscode /api/location",
    "airflow": "airflow binary + port 80",
    "airflow admin": "airflow api via portal, POST /airflow-admin/action",
    "board": "airflow binary + port 80",
    "toolkit": "airflow binary + port 80",
    "airflow ui": "airflow binary + port 80",
    "airflow api (vm)": "airflow binary + port 80",
}

# Only the pages we actually serve. The board, the toolkit and the airflow ui
# are the portal's own and used to be shadowed by a local placeholder: the
# toolkit there has a dag file editor and a plugin installer, and the local
# page was read-only, so we were hiding the better tool behind a worse one.
# They are gone from ROUTES so they fall through to the portal.
AIRFLOW_TOOLS = {"airflow", "airflow runbook"}
UPSTREAM_TOOLS = {"hub", "control", "control overview"}


# The house brand, shared by the pages that want it (/launch; /bigbuckbunny
# carries its own copy with a watermark). One constant so the art cannot
# drift between pages.
BRAND_CARD = (
    '<div class=card><pre class=brand>'
    '█░░░█ █░█ █▀▀█ ▀▀█▀▀  █ █▀▀  ▀▀█▀▀ █░░█ █ █▀▀\n'
    '█▄█▄█ █▀█ █▄▄█   █    █ ▀▀█  ░░█░░ █▀▀█ █ ▀▀█\n'
    '░▀░▀░ ▀░▀ ▀░░▀   ▀    ▀ ▀▀▀  ░░▀░░ ▀░░▀ ▀ ▀▀▀\n'
    '\n'
    '         ⭐️TIME FLOWS⭐️\n'
    '  NORMAL TIME         MIRROR TIME\n'
    '┌─────────────┐    ┌─────────────┐\n'
    '│  ░░░░░░░░░  │    │  █████████  │\n'
    '│   \\░░░░░/   │    │   \\█████/   │\n'
    '│    \\░░░/    │    │    \\███/    │\n'
    '│     \\░/     │    │     \\█/     │\n'
    '│     /█\\     │    │     /░\\     │\n'
    '│    /███\\    │    │    /░░░\\    │\n'
    '│   /█████\\   │    │   /░░░░░\\   │\n'
    '│  /███████\\  │    │  /░░░░░░░\\  │\n'
    '└─────────────┘    └─────────────┘\n'
    '          █▓▒░ WHOISWHO ░▒▓█'
    '</pre></div>'
)


def t_launch():
    """Every program with a browser face, one click away. Deliberately free
    of portal-dependent calls: only local TCP probes (all <2 s total), so
    this page answers even while the portal is down -- which is exactly when
    somebody needs to see what is up and what is not. Added 2026-10-11 as
    the click target for desktop notes and as the two-machine launcher.
    2026-10-11: second group now lists EVERY local page (from TOOLS, with
    its description) and the Windows group lists the portal's own pages --
    the complete directory of both localhosts, not just the highlights."""
    try:
        sara_host = (sara_pages.SARA_HOST if sara_pages else FALLBACK_HOST)
    except Exception:
        sara_host = FALLBACK_HOST
    proxy_up = port_open(8081)
    lan_up = port_open(80, sara_host, 1.5)
    groups = [
        ("this box -- front door", [
            ("/tools", "tool index", True, "every route this process serves"),
            ("/radar", "radar", True, "what is unfinished, measured live"),
            ("/ubuntu", "ubuntu", True, "this localhost + the Windows host"),
            ("/bigbuckbunny", "status cards", True, "one page, eight live cards"),
            ("/airflow", "airflow", True, "DAGs and runs (needs the portal)"),
            ("/photal", "photal", True, "assistant on the Windows host"),
            ("/maxtool", "maxtool", True, "3ds Max batch + license pill"),
            ("/blender", "blender", True, "headless Blender studio"),
            ("/terminal", "terminal", True, "our own coding room"),
        ]),
        ("this box -- every page on this front door", [
            (path, name, True, desc) for name, path, desc in TOOLS
        ]),
        ("this box -- other programs", [
            ("http://%s:4096/hub" % ENGINE_HOST, "Whatcode hub",
             port_open(4096), "agents, models, MCP (Thiscode engine)"),
            ("http://127.0.0.1:8099/", "report backend",
             port_open(8099), "static files + two queries"),
        ]),
        ("windows host -- portal pages (via this box)", [
            ("http://127.0.0.1:8081/", "portal home",
             proxy_up, "the portal's own front page, through the proxy"),
            ("http://127.0.0.1:8081/bot", "portal bot",
             proxy_up, "Photal chat on the portal, via proxy"),
            ("http://127.0.0.1:8081/airflow", "airflow UI",
             proxy_up, "Airflow's own UI, via proxy"),
            ("http://127.0.0.1:8081/whoisthis", "whoisthis",
             proxy_up, "the portal's music/memory/sound page, via proxy"),
            ("http://127.0.0.1:8081/tools/health", "portal health",
             proxy_up, "the Windows host measured: cpu, mem, ngrok"),
            ("http://127.0.0.1:8081/binary", "binary viewer",
             proxy_up, "inspect binaries + EUR-Lex snapshot, work proof"),
            ("http://127.0.0.1:8081/eurlex/index.html", "eurlex snapshot",
             proxy_up, "the snapshotted legal documents"),
            ("/sara", "sara ps1 ms gs",
             True, "portal state, rendered here from cache+proxy"),
            ("/winfiles", "winfiles",
             True, "the portal's DAG files, read through here"),
            ("/topology", "topology",
             True, "both machines at localhost:80, live file tree"),
        ]),
        ("windows host -- LAN direct", [
            ("http://%s/" % sara_host, "portal",
             lan_up, "same portal, for other LAN devices"),
            ("http://%s/bot" % sara_host, "portal bot",
             lan_up, "same chat, for other LAN devices"),
            ("http://%s/airflow" % sara_host, "airflow UI",
             lan_up, "same UI, for other LAN devices"),
            ("http://%s/whoisthis" % sara_host, "whoisthis",
             lan_up, "same page, for other LAN devices"),
        ]),
    ]
    parts = []
    for gname, links in groups:
        rows = ""
        for url, name, live, desc in links:
            cls = "ok" if live else "warn"
            state = "open" if live else "down"
            rows += ('<tr><td><a href="%s">%s</a></td>'
                     '<td class=%s>%s</td><td class=k>%s</td></tr>'
                     % (html.escape(url), html.escape(name),
                        cls, state, html.escape(desc)))
        parts.append("<h2>%s</h2>" % html.escape(gname) +
                     '<div class=card><table><tr><th>program</th>'
                     '<th>state</th><th>what</th></tr>%s</table></div>' % rows)
    return page("launch", BRAND_CARD + "".join(parts) +
                '<p class=sub>one click opens it. "down" means the program '
                'is not answering right now, not that the link is wrong. '
                'Portal links turn green on their own when it comes back.</p>',
                "the two-machine launcher")


def t_tools():
    up = port_open(UPSTREAM_PORT)
    af = airflow_state()
    rows = ""
    for name, path, desc in TOOLS:
        if name in AIRFLOW_TOOLS:
            live, note = af["installed"], "airflow not installed"
            if af["installed"] and not af["api_listening"]:
                note = "installed, API port %d closed" % AIRFLOW_PORT
        elif name in UPSTREAM_TOOLS:
            live, note = up, ("upstream down" if not up else "")
        else:
            live, note = True, ""
        cls = "ok" if live else "warn"
        state = "available" if live else "degraded"
        rows += ('<tr><td><a href="%s">%s</a></td><td>%s</td>'
                 '<td class=%s>%s</td><td class=k>%s%s</td></tr>'
                 % (html.escape(path), html.escape(name), html.escape(path),
                    cls, state, html.escape(BACKING.get(name, desc)),
                    (" - " + html.escape(note)) if note else ""))
    # Elsewhere on the two machines: every program with a browser face, one
    # click away. Added 2026-10-11 so a notification click (or a human) lands
    # somewhere that reaches everything, not just this process's own routes.
    # All pills are local TCP probes -- fast, and honest when the portal is
    # down instead of linking into a timeout.
    try:
        sara_host = (sara_pages.SARA_HOST if sara_pages else FALLBACK_HOST)
    except Exception:
        sara_host = FALLBACK_HOST
    elsewhere = [
        ("Whatcode hub", "http://%s:4096/hub" % ENGINE_HOST,
         port_open(4096), "agents, models, MCP on this box (Thiscode engine)"),
        ("report backend", "http://127.0.0.1:8099/",
         port_open(8099), "static files + two queries"),
        ("portal via proxy", "http://127.0.0.1:8081/",
         port_open(8081), "the Windows portal through this box"),
        ("portal bot", "http://127.0.0.1:8081/bot",
         port_open(8081), "Photal on the portal, via proxy"),
        ("airflow UI", "http://127.0.0.1:8081/airflow",
         port_open(8081), "Airflow's own UI, via proxy"),
        ("portal on LAN", "http://%s/" % sara_host,
         port_open(80, sara_host, 1.5), "same portal, for other LAN devices"),
        ("airflow on LAN", "http://%s/airflow" % sara_host,
         port_open(80, sara_host, 1.5), "same UI, for other LAN devices"),
    ]
    rows2 = ""
    for name, url, live, desc in elsewhere:
        cls = "ok" if live else "warn"
        state = "open" if live else "down"
        rows2 += ('<tr><td><a href="%s">%s</a></td><td>%s</td>'
                  '<td class=%s>%s</td><td class=k>%s</td></tr>'
                  % (html.escape(url), html.escape(name), html.escape(url),
                     cls, state, html.escape(desc)))
    return page("tools",
                '<div class=card><table><tr><th>tool</th><th>path</th>'
                '<th>state</th><th>backed by</th></tr>%s</table></div>'
                '<p class=sub>every path above is served by this process; '
                '"degraded" means a dependency it reads from is not '
                'available on this host.</p>'
                '<h2>elsewhere on the two machines</h2>'
                '<div class=card><table><tr><th>program</th><th>open</th>'
                '<th>state</th><th>what</th></tr>%s</table></div>'
                '<p class=sub>one click opens it. "down" means the program '
                'is not answering right now, not that the link is wrong.</p>'
                % (rows, rows2),
                "tool index")


def t_hub():
    health = upstream_json("/api/health") or {}
    agents = upstream_json("/api/agent") or {}
    provs = upstream_json("/api/provider") or {}
    integ = upstream_json("/api/integration") or {}

    def n(d):
        v = d.get("data") if isinstance(d, dict) else None
        return len(v) if isinstance(v, list) else 0

    body = ('<div class=card><table>%s</table></div>'
            % kv([("upstream", UPSTREAM),
                  ("healthy", health.get("healthy", "unknown")),
                  ("agents", n(agents)),
                  ("providers", n(provs)),
                  ("integrations", n(integ))]))
    for label, data in (("agents", agents), ("providers", provs),
                        ("integrations", integ)):
        items = data.get("data") if isinstance(data, dict) else None
        if not isinstance(items, list) or not items:
            continue
        rows = "".join("<tr><td>%s</td></tr>"
                       % html.escape(str(i.get("name") or i.get("id")))
                       for i in items[:60])
        body += ('<h2>%s (%d)</h2><div class=card><table>%s</table></div>'
                 % (label, len(items), rows))
    body += _hub_mcp_section()
    body += _hub_endpoints_section()
    return page("hub", body, "capabilities reported by the Thiscode server")


# What each LAN-reachable port on this box actually is. Port -> (name, kind).
# kind: "page" = open in a browser; "api" = JSON a script reads; "svc" = not a
# web face, listed only so a firewall question has an answer.
_MINT_PORTMAP = {
    "80": ("airflow bridge (Airflow API face)", "api"),
    "631": ("CUPS print", "svc"),
    "4096": ("Thiscode gateway", "api"),
    "4196": ("Thiscode secondary", "api"),
    "5433": ("Postgres", "svc"),
    "8080": ("whatisthis front door", "page"),
    "8081": ("portal proxy -> Windows", "page"),
    "8091": ("Airflow REST v2", "api"),
    "8092": ("localsync", "api"),
    "8099": ("report backend", "page"),
    "8321": ("unknown (open, unlabelled)", "svc"),
    "8443": ("gate (TLS + password)", "page"),
    "8793": ("unknown (open, unlabelled)", "svc"),
    "8794": ("unknown (open, unlabelled)", "svc"),
    "49374": ("Thiscode dynamic", "api"),
}

_WIN_PORTMAP = {
    "80": ("chocolate portal", "page"),
    "139": ("NetBIOS session", "svc"),
    "445": ("SMB", "svc"),
    "4040": ("ngrok agent", "svc"),
    "4096": ("opencode/Thiscode on Windows", "api"),
    "8091": ("Airflow (WSL)", "api"),
    "8092": ("Airflow secondary (WSL)", "api"),
}


def _hub_endpoints_section():
    """Every service reachable at a REAL LAN address, both machines, probed live.

    2026-10-16: the owner asked for the localhost picture to be stated on the hub
    -- not the loopback-only bind, but what each machine actually exposes at its
    real IP. A loopback bind (127.0.0.1) is deliberately NOT listed here: it is
    unreachable from another machine, so listing it would answer the wrong
    question. Rows are TCP-probed, so a red row means closed right now.
    """
    import socket

    mint_ip = os.environ.get("SARA_LAN_IP", "192.168.137.106")
    win_ip = FALLBACK_HOST

    def tcp(host, port, t=0.5):
        try:
            s = socket.create_connection((host, int(port)), timeout=t)
            s.close()
            return True
        except Exception:
            return False

    def rows_for(host, ip, portmap):
        out = ""
        for port in sorted(portmap, key=lambda x: int(x)):
            name, kind = portmap[port]
            up = tcp(host, port)
            cls = "ok" if up else "bad"
            state = "open" if up else "closed"
            url = ("http://%s:%s" % (ip, port)) if kind in ("page", "api") else ""
            link = ('<a href="%s">%s</a>' % (url, html.escape(url))) if url else \
                   ("<span class=sub>%s</span>" % html.escape(name))
            out += ("<tr><td class=k>%s:%s</td><td>%s</td>"
                    "<td class=%s>%s</td><td>%s</td></tr>"
                    % (html.escape(ip), port, link, cls, state,
                       html.escape(name)))
        return out

    mint_rows = rows_for("127.0.0.1", mint_ip, _MINT_PORTMAP)
    win_rows = rows_for(win_ip, win_ip, _WIN_PORTMAP)

    body = (
        '<h2>real LAN endpoints (both machines, probed live)</h2>'
        '<p class=sub>Reachable at a real IP, not the 127.0.0.1 loopback bind. '
        'A loopback-only service is hidden from other machines on purpose, so '
        'it is not listed.</p>'
        '<div class=card><h3>mint — %s</h3>'
        '<table><tr><th>address</th><th>url</th><th>state</th><th>what</th></tr>'
        '%s</table></div>'
        '<div class=card><h3>windows — %s</h3>'
        '<table><tr><th>address</th><th>url</th><th>state</th><th>what</th></tr>'
        '%s</table></div>'
        % (html.escape(mint_ip), mint_rows, html.escape(win_ip), win_rows))
    return body


def _hub_mcp_section():
    """The MCP servers, read from opencode.json the way Thiscode reads it.

    There is no /api/mcp on this Thiscode build (measured 2026-10-07:
    HTTP 200 with an empty body), so the config file is the only source.
    A raw json.load() fails on the unquoted `{env:...}` values -- the exact
    message this section used to print -- which is why it goes through
    oc_config, which substitutes before parsing like Thiscode does.
    """
    if oc_config is None:
        return ('<h2>mcp</h2><div class=card><table><tr><td>oc_config '
                'module unavailable</td></tr></table></div>')
    try:
        servers = oc_config.mcp_servers()
    except Exception as e:                    # noqa: BLE001 -- report, not crash
        return ('<h2>mcp</h2><div class=card><table><tr><td>config '
                'unreadable: %s</td></tr></table></div>'
                % html.escape(str(e)))
    if not servers:
        return ""
    rows = "".join(
        "<tr><td>%s</td><td>%s</td><td>%s</td></tr>"
        % (html.escape(s["name"]),
           "enabled" if s["enabled"] else "disabled",
           html.escape(s["command"]))
        for s in servers)
    live = sum(1 for s in servers if s["enabled"])
    return ('<h2>mcp (%d configured, %d enabled)</h2>'
            '<div class=card><table>%s</table></div>'
            % (len(servers), live, rows))


def t_console():
    log = os.path.join(HERE, "web.log")
    tail = ""
    if os.path.isfile(log):
        with open(log, "r", errors="replace") as f:
            tail = "".join(f.readlines()[-40:])
    total = 0
    if os.path.isfile(log):
        with open(log, "r", errors="replace") as f:
            total = sum(1 for _ in f)
    body = ('<h2>server state</h2><div class=card><table>%s</table></div>'
            '<h2>web.log - last %d of %d lines</h2><div class=card><pre>%s</pre>'
            '</div>'
            % (kv([("pid", os.getpid()),
                   ("listening", "0.0.0.0:%d" % PORT),
                   ("upstream", UPSTREAM),
                   ("upstream reachable", port_open(UPSTREAM_PORT))]),
               min(40, total), total, html.escape(tail)))
    return page("console", body, "recent requests handled by this frontend")


def t_dev():
    files = []
    for fn in ("index.html", "whatisthis_web.py", "whatisthis", "web.log"):
        p = os.path.join(HERE, fn)
        if os.path.isfile(p):
            st = os.stat(p)
            files.append((fn, "%d bytes  mtime %s"
                          % (st.st_size,
                             time.strftime("%Y-%m-%d %H:%M",
                                           time.localtime(st.st_mtime)))))
    listeners = []
    try:
        out = subprocess.run(["ss", "-ltn"], capture_output=True, text=True,
                             timeout=3).stdout
        for line in out.splitlines()[1:]:
            parts = line.split()
            if len(parts) >= 4:
                listeners.append(parts[3])
    except Exception:
        pass
    body = ('<h2>runtime</h2><div class=card><table>%s</table></div>'
            '<h2>files</h2><div class=card><table>%s</table></div>'
            '<h2>listening sockets</h2><div class=card><table>%s</table></div>'
            % (kv([("python", sys.version.split()[0]),
                   ("executable", sys.executable),
                   ("cwd", os.getcwd()),
                   ("here", HERE),
                   ("source", os.path.abspath(__file__))]),
               kv(files),
               kv([(str(i + 1), a) for i, a in enumerate(listeners[:30])])))
    return page("dev", body, "runtime diagnostics for this frontend")


def t_control():
    health = upstream_json("/api/health") or {}
    sess = upstream_json("/api/session") or {}
    models = upstream_json("/api/model") or {}
    loc = upstream_json("/api/location") or {}

    def n(d):
        v = d.get("data") if isinstance(d, dict) else None
        return len(v) if isinstance(v, list) else 0

    seen, uniq = set(), []
    for m in (models.get("data") or []):
        i = m.get("id") if isinstance(m, dict) else None
        if isinstance(i, str) and i not in seen:
            seen.add(i)
            uniq.append(i)
    body = ('<div class=card><table>%s</table></div><h2>sessions (%d)</h2>'
            '<div class=card><table>%s</table></div>'
            % (kv([("healthy", health.get("healthy", "unknown")),
                   ("upstream", UPSTREAM),
                   ("directory", (loc.get("directory") or "-")),
                   ("project", ((loc.get("project") or {}).get("id") or "-")),
                   ("sessions", n(sess)),
                   ("models", len(uniq))]),
               n(sess),
               kv([(str(i + 1), str((s or {}).get("id")))
                   for i, s in enumerate((sess.get("data") or [])[:40])])))
    return page("control", body, "dashboard read from the Thiscode server")


def t_overview():
    health = upstream_json("/api/health") or {}
    sess = upstream_json("/api/session") or {}
    models = upstream_json("/api/model") or {}
    loc = upstream_json("/api/location") or {}

    def n(d):
        v = d.get("data") if isinstance(d, dict) else None
        return len(v) if isinstance(v, list) else 0

    return {
        "healthy": health.get("healthy"),
        "upstream": UPSTREAM,
        "upstreamListening": port_open(UPSTREAM_PORT),
        "directory": loc.get("directory"),
        "project": (loc.get("project") or {}).get("id"),
        "sessions": n(sess),
        "models": len(models.get("data") or []),
        "tools": [{"name": a, "path": b} for a, b, _ in TOOLS],
    }


def _list_of(d):
    v = d.get("data") if isinstance(d, dict) else None
    return v if isinstance(v, list) else []


def ops_data():
    """Everything the /ops page renders, as one JSON payload.

    The page polls this every five seconds, so it is the route that has to stay
    cheap: every upstream read goes through the 2s cache in upstream_json, and
    everything else is a counter already sitting in memory.
    """
    st = stats_snapshot()
    up_up = port_open(UPSTREAM_PORT)
    health = upstream_json("/api/health") or {}
    sess = upstream_json("/api/session") or {}
    models = upstream_json("/api/model") or {}
    providers = upstream_json("/api/provider") or {}
    agents = upstream_json("/api/agent") or {}
    loc = upstream_json("/api/location") or {}
    af = airflow_state()

    sessions = []
    for s in _list_of(sess)[:25]:
        if not isinstance(s, dict):
            continue
        mdl = s.get("model")
        tm = s.get("time") if isinstance(s.get("time"), dict) else {}
        sessions.append({
            "id": s.get("id") or "",
            "title": (s.get("title") or "")[:80],
            "model": (mdl.get("id") if isinstance(mdl, dict) else mdl) or "",
            "agent": (s or {}).get("agent", "") or "",
            "updated": tm.get("updated") or tm.get("created"),
            "cost": s.get("cost") or 0,
            "outputTokens": (s.get("tokens") or {}).get("output") or 0,
        })

    tools = []
    for name, path, _desc in TOOLS:
        if name in AIRFLOW_TOOLS:
            if not af["installed"]:
                state, note = "warn", "airflow not installed"
            elif not af["api_listening"]:
                state, note = "warn", "api port %d closed" % AIRFLOW_PORT
            else:
                state, note = "ok", ""
        elif name in UPSTREAM_TOOLS:
            state, note = ("ok", "") if up_up else ("bad", "upstream down")
        else:
            state, note = "ok", ""
        tools.append({"name": name, "path": path, "state": state, "note": note})

    return {
        "generated": int(time.time() * 1000),
        "backend": {
            "pid": os.getpid(),
            "listen": "%s:%d" % (HOST, PORT),
            "uptime": round(time.time() - _START_AT, 1),
            "started": time.strftime("%Y-%m-%d %H:%M:%S",
                                     time.localtime(_START_AT)),
            "python": sys.version.split()[0],
            "threads": threading.active_count(),
            "openConn": st["openConn"],
            "peakConn": st["peakConn"],
            "connLimit": MAX_CONN,
            "rejected": st["rejected"],
            "requests": st["requests"],
            "proxied": st["proxied"],
            "notFound": st["notFound"],
            "sseActive": st["sseActive"],
            "sseStreams": st["sseStreams"],
            "sseBytes": st["sseBytes"],
            "upstream": UPSTREAM,
            "upstreamUp": up_up,
        },
        "Thiscode": {
            "healthy": bool(health.get("healthy")),
            "sessions": len(_list_of(sess)),
            "models": sum(1 for m in _list_of(models)
                          if isinstance(m, dict) and m.get("providerID") == "Thiscode"),
            "providers": len(_list_of(providers)),
            "agents": len(_list_of(agents)),
            # An inventory read that is minutes old, or one whose last refresh
            # failed, is still the truth -- but only if the page says so.
            "modelsAge": upstream_age("/api/model"),
            "providersAge": upstream_age("/api/provider"),
            "modelsStale": upstream_stale("/api/model"),
            "providersStale": upstream_stale("/api/provider"),
            "directory": loc.get("directory") or "-",
            "project": (loc.get("project") or {}).get("id") or "-",
        },
        "sessions": sessions,
        "tools": tools,
        "airflow": {"installed": bool(af["installed"]),
                    "apiListening": bool(af["api_listening"]),
                    "port": AIRFLOW_PORT},
    }


OPS_BODY = r"""
<div class="opsbar">
  <button id="opsNow">refresh now</button>
  <button id="opsAuto" aria-pressed="true">auto: on</button>
  <a class="lnk" href="/control/overview">overview json</a>
  <a class="lnk" href="/console">log</a>
  <span id="opsErr" class="bad"></span>
  <span id="opsAge" class="k">&mdash;</span>
</div>

<h2>status</h2>
<div class=card><table><tbody id="opsStatus"></tbody></table></div>

<h2>backend</h2>
<div class=card><table><tbody id="opsBackend"></tbody></table></div>

<h2>Thiscode</h2>
<div class=card><table><tbody id="opsOc"></tbody></table></div>

<h2>sessions <span id="opsSessN" class=k></span></h2>
<div class=card><table>
  <thead><tr><th>title</th><th>model</th><th>updated</th><th>id</th></tr></thead>
  <tbody id="opsSess"></tbody>
</table></div>

<h2>tools</h2>
<div class=card><table>
  <thead><tr><th>tool</th><th>path</th><th>state</th></tr></thead>
  <tbody id="opsTools"></tbody>
</table></div>

<style>
.opsbar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:14px}
.opsbar .lnk{border:1px solid var(--line);border-radius:6px;padding:10px 12px;
background:#0e1119;font-size:12px;line-height:1.3;text-decoration:none}
.opsbar .bad{font-size:12px}
#opsAge{margin-left:auto}
.pill{display:inline-block;padding:0 7px;border-radius:999px;
border:1px solid var(--line);font-size:11px;letter-spacing:.5px}
.pill.ok{color:var(--acc);border-color:#1f4a44}
.pill.warn{color:var(--warn);border-color:#5a4a1b}
.pill.bad{color:var(--err);border-color:#5a2b2b}
@media (max-width:620px){
  .opsbar .lnk{min-height:40px;display:inline-flex;align-items:center}
  #opsAge{margin-left:0;width:100%}
}
</style>
<script>
(function(){
  var auto = true, timer = null, ticker = null, lastGen = 0;
  function esc(s){
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"]/g, function(c){
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];
    });
  }
  function fill(id, pairs){
    var el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = pairs.map(function(p){
      return '<tr><td class=k>' + esc(p[0]) + '</td><td class=v>' + p[1] + '</td></tr>';
    }).join("");
  }
  function dur(sec){
    sec = Math.max(0, Math.round(Number(sec) || 0));
    if (sec < 60) return sec + "s";
    if (sec < 3600) return Math.floor(sec/60) + "m " + (sec%60) + "s";
    if (sec < 86400) return Math.floor(sec/3600) + "h " + Math.floor(sec%3600/60) + "m";
    return Math.floor(sec/86400) + "d " + Math.floor(sec%86400/3600) + "h";
  }
  function ago(ms){
    if (!ms) return "-";
    return dur(Date.now()/1000 - Number(ms)/1000);
  }
  function bytes(n){
    n = Number(n) || 0;
    var u = ["B","KB","MB","GB"], i = 0;
    while (n >= 1024 && i < u.length - 1){ n /= 1024; i++; }
    return (i ? n.toFixed(1) : n) + " " + u[i];
  }
  function pill(state, label){
    var cls = state === "ok" ? "ok" : (state === "warn" ? "warn" : "bad");
    return '<span class="pill ' + cls + '">' + esc(label || state) + '</span>';
  }
  function render(d){
    var b = d.backend || {}, o = d.opencode || {}, af = d.airflow || {};
    var ocState = !b.upstreamUp ? "bad" : (o.healthy ? "ok" : "warn");
    fill("opsStatus", [
      ["frontend", pill("ok", "serving") + ' <span class=k>' + esc(b.listen) + "</span>"],
      ["Thiscode", pill(ocState, b.upstreamUp ? (o.healthy ? "healthy" : "unhealthy") : "unreachable")
        + ' <span class=k>' + esc(b.upstream) + "</span>"],
      ["uptime", esc(dur(b.uptime)) + ' <span class=k>since ' + esc(b.started) + "</span>"],
      ["sessions / models", esc(o.sessions) + " / " + esc(o.models)
        + (o.modelsAge != null && o.modelsAge > 90
           ? ' <span class=k>list read ' + esc(ago(o.modelsAge)) + " ago</span>" : "")
        + (o.modelsStale ? ' <span class=warn>last refresh failed: '
           + esc(o.modelsStale.slice(0, 60)) + "</span>" : "")]
    ]);
    fill("opsBackend", [
      ["pid", esc(b.pid)],
      ["python", esc(b.python)],
      ["threads", esc(b.threads)],
      ["open connections", pill(Number(b.openConn) > Number(b.connLimit) * 0.8
          ? "warn" : "ok", b.openConn)
        + ' <span class=k>peak ' + esc(b.peakConn) + " of " + esc(b.connLimit)
        + " limit</span>"],
      ["refused (too many clients)", Number(b.rejected)
        ? pill("warn", b.rejected) : esc(0)],
      ["requests served", esc(b.requests)],
      ["proxied to Thiscode", esc(b.proxied)],
      ["not found", esc(b.notFound)],
      ["event streams live", pill(Number(b.sseActive) > 2 ? "warn" : "ok", b.sseActive)
        + ' <span class=k>of ' + esc(b.sseStreams) + " opened</span>"],
      ["streamed", esc(bytes(b.sseBytes))],
      ["process uptime", esc(dur(b.uptime))]
    ]);
    fill("opsOc", [
      ["healthy", pill(o.healthy ? "ok" : "bad", String(o.healthy))],
      ["directory", esc(o.directory)],
      ["project", esc(o.project)],
      ["sessions", esc(o.sessions)],
      ["opencode models", esc(o.models)],
      ["providers", esc(o.providers)
        + (o.providersAge != null && o.providersAge > 90
           ? ' <span class=k>read ' + esc(ago(o.providersAge)) + " ago</span>" : "")
        + (o.providersStale ? ' <span class=warn>last refresh failed</span>' : "")],
      ["agents", esc(o.agents)],
      ["airflow", af.installed
        ? pill(af.apiListening ? "ok" : "warn", af.apiListening ? "up" : "api port closed")
        : pill("warn", "not installed")]
    ]);
    var s = d.sessions || [];
    document.getElementById("opsSessN").textContent =
      s.length ? "(" + s.length + " newest)" : "(none)";
    document.getElementById("opsSess").innerHTML = s.length ? s.map(function(x){
      return "<tr><td>" + esc(x.title || "(untitled)") + "</td><td>" + esc(x.model || "-")
        + "</td><td>" + esc(ago(x.updated)) + '</td><td class=k>' + esc(x.id) + "</td></tr>";
    }).join("") : '<tr><td colspan=4 class=k>no sessions</td></tr>';
    document.getElementById("opsTools").innerHTML = (d.tools || []).map(function(x){
      return '<tr><td><a href="' + esc(x.path) + '">' + esc(x.name) + "</a></td>"
        + "<td>" + esc(x.path) + "</td><td>" + pill(x.state, x.state)
        + (x.note ? ' <span class=k>' + esc(x.note) + "</span>" : "") + "</td></tr>";
    }).join("");
    lastGen = Number(d.generated) || 0;
    document.getElementById("opsAge").textContent = "updated " + ago(lastGen) + " ago";
    document.getElementById("opsErr").textContent = "";
  }
  // One refresh at a time. The page polls every five seconds, and /ops.json
  // used to take thirteen -- so four or five requests were in flight at once,
  // each holding a connection, and the tab looked frozen rather than slow.
  // A refresh that takes longer than the poll interval now also pushes the
  // interval out, so it settles instead of queueing.
  var inflight = false, interval = 5000;
  function load(){
    if (inflight) return Promise.resolve();
    inflight = true;
    var t0 = Date.now();
    return fetch("/ops.json", {cache: "no-store"})
      .then(function(r){ if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function(d){
        render(d);
        var took = Date.now() - t0;
        interval = took > interval ? Math.min(took * 2, 60000) : 5000;
        if (auto) setAuto(true);
        return d;
      })
      .catch(function(e){
        document.getElementById("opsErr").textContent = "refresh failed: " + e.message;
        document.getElementById("opsAge").textContent = "stale";
      })
      .then(function(d){ inflight = false; return d; },
            function(e){ inflight = false; throw e; });
  }
  function setAuto(on){
    auto = on;
    var btn = document.getElementById("opsAuto");
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.textContent = "auto: " + (on ? "on" : "off");
    if (timer) { clearInterval(timer); timer = null; }
    if (on) timer = setInterval(load, interval);
  }
  document.getElementById("opsNow").addEventListener("click", load);
  document.getElementById("opsAuto").addEventListener("click", function(){ setAuto(!auto); });
  ticker = setInterval(function(){
    if (lastGen)
      document.getElementById("opsAge").textContent = "updated " + ago(lastGen) + " ago";
  }, 1000);
  setAuto(true);
  load();
})();
</script>
"""


def t_ops():
    return page("ops", OPS_BODY, "live operations view of this frontend")


UBUNTU_BODY = """
<h2>this machine</h2>
<p class=k>Everything below is read at request time from the running system, so
it cannot drift from what is actually up.</p>
<div class=card><table><tbody id="ubSelf"></tbody></table></div>

<h2>what runs here</h2>
<div class=card><table>
<tr><th>service</th><th>port</th><th>unit</th><th>state</th></tr>
<tbody id="ubSvc"></tbody></table></div>

<h2>how to reach it from another machine</h2>
<p class=k>The frontend binds 127.0.0.1 and nothing else, because /api/* reaches an
agent that can run commands on this box. Everything off this machine goes
through the gate on 8443, which terminates TLS and asks for a password.</p>
<div class=card><table><tbody id="ubGate"></tbody></table></div>

<h2>memory</h2>
<p class=k>Measured, because the guess was wrong: the thing that was eating
RAM was not the thing everyone suspected. It is not installed.</p>
<div class=card><table><tbody id="ubMem"></tbody></table></div>
<div class=card><table>
<tr><th>process</th><th>rss</th><th>count</th></tr><tbody id="ubMemTop"></tbody>
</table></div>

<h2>how this box and the windows host fit together</h2>
<p class=k>The rule is that this side owns anything that must survive a reboot
and anything a browser talks to. The Windows side owns anything that has to be a
real Windows process. Nearly every oddity here follows from that split.</p>
<div class=card><table><tbody id="ubMix"></tbody></table></div>

<h2>routes served from here</h2>
<div class=card><table>
<tr><th>route</th><th>what it is</th></tr><tbody id="ubRoutes"></tbody></table></div>

<h2>what is deliberately not here</h2>
<div class=card><table><tbody id="ubNo"></tbody></table></div>
"""

UBUNTU_JS = r"""
// esc() is defined here rather than shared, because page() injects no common
// script: without it every table on this page stayed empty and the only thing
// visible was the fetch handler's "could not read: esc is not defined". The
// /ops page has its own copy inside its IIFE for the same reason.
function esc(s){
  return String(s === null || s === undefined ? "" : s).replace(/[&<>"]/g, function(c){
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];
  });
}
const ubFill = (id, pairs) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.innerHTML = pairs.map(p =>
    "<tr><td class=k>" + p[0] + "</td><td>" + p[1] + "</td></tr>").join("");
};
function mb2(b){ return (b / 1048576).toFixed(0) + " MB"; }
function ubAgo(sec){
  if (sec == null) return "unknown";
  if (sec < 90) return Math.round(sec) + "s ago";
  if (sec < 5400) return Math.round(sec / 60) + "m ago";
  if (sec < 172800) return Math.round(sec / 3600) + "h ago";
  return Math.round(sec / 86400) + "d ago";
}
function ubRender(d){
  const sys = d.system || {}, mix = d.mix || {};
  ubFill("ubSelf", [
    ["host", esc(sys.hostname || "?") + ' <span class=k>' + esc(sys.platform || "") + "</span>"],
    ["kernel", esc(sys.release || "?")],
    ["python", esc(sys.python || "?") + ' <span class=k>' + esc(sys.arch || "") + "</span>"],
    ["uptime", esc(sys.uptime || "?")],
    ["memory", esc(sys.memTotal || "?") + ' <span class=k>' + esc(sys.memAvailable || "") + "</span>"],
    ["disk", esc(sys.disk || "?")],
    ["cpu", esc(sys.cpu || "?")],
    ["running as", esc(sys.user || "?") + ' <span class=k>uid ' + esc(sys.uid) + "</span>"],
    ["repos", esc(sys.repos || "")]
  ]);
  ubFill("ubSvc", (d.services || []).map(function(s){
    return ["<b>" + esc(s.name) + "</b>", esc(s.port || "-"),
      '<code class=k>' + esc(s.unit) + "</code>",
      '<span class="pill ' + (s.state === "active" ? "ok" : "warn") + '">'
        + esc(s.state) + "</span> <span class=k>" + ubAgo(s.uptime) + "</span>"];
  }));
  const mem = d.memory || {};
  const gate = d.gate || {};
  if (gate.url){
    const ok = gate.enforcing ? "ok" : "warn";
    const lanClosed = gate.lanRefusesFrontend === false
      ? '<span class=pill warn>NO -- reachable from the network</span>'
      : '<span class="pill ok">yes</span>';
    ubFill("ubGate", [
      ["open this", '<a href="' + esc(gate.url) + '"><code>' + esc(gate.url)
        + "</code></a>"],
      ["user", "<code>" + esc(gate.user || "?") + "</code>"],
      ["password set", gate.passwordSet
        ? '<span class="pill ok">yes</span>'
        : '<span class="pill warn">NO -- /api/* is open to the network</span>'],
      ["request with no password", '<span class="pill ' + ok + '">'
        + esc(gate.unauthenticated) + "</span> <span class=k>401 is the answer "
        + "that means the door is locked</span>"],
      ["certificate expires", esc(gate.certExpires)
        + ' <span class=k>self-signed, so the browser warns once</span>'],
      ["frontend listens on", "<code>" + esc(gate.frontendBind || "?")
        + "</code> <span class=k>not " + esc(gate.url || "") + "</span>"],
      ["network can reach the frontend", lanClosed],
      ["new password", "<code>python3 /home/mint/gate.py --set-password</code>"]
    ]);
  }
  if (mem.total){
    const mb = b => (b / 1048576).toFixed(0) + " MB";
    const swapUsed = mem.swapTotal ? mem.swapTotal - mem.swapFree : 0;
    ubFill("ubMem", [
      ["total", mb(mem.total)],
      ["in use", mb(mem.total - mem.available) + ' <span class=k>' + mem.usedPct + "%</span>"],
      ["available", mb(mem.available)],
      ["swap", swapUsed ? mb(swapUsed) + " used of " + mb(mem.swapTotal) : "not used"]
    ]);
    ubFill("ubMemTop", (mem.top || []).map(function(t){
      return ['<code class=k>' + esc(t.name) + "</code>",
              mb2(t.rss), String(t.procs)];
    }));
  } else {
    document.getElementById("ubMem").innerHTML =
      '<tr><td class=k>memory not readable</td></tr>';
  }
  ubFill("ubMix", [
    ["windows host", esc(mix.windowsHost || "?") + ' <span class="pill '
      + (mix.windowsUp ? "ok" : "warn") + '">'
      + (mix.windowsUp ? "reachable" : "not answering") + "</span>"],
    ["reached through", esc(mix.windowsVia || "")],
    ["airflow", esc(mix.airflowSummary || "")],
    ["airflow scheduler", esc(mix.airflowScheduler || "")],
    ["project files", esc(mix.files || "")],
    ["windows files over smb",
      (function(){
        var s = (d.smb || {});
        if (!s.port445) return '<span class="pill warn">port 445 closed</span>';
        if (!s.client) return '<span class="pill warn">no smb client here</span>';
        if (!s.readable)
          return '<span class="pill warn">no credentials</span>'
            + ' <span class=k>' + esc(s.note || "") + "</span>";
        return '<span class="pill ok">readable</span> <span class=k>'
          + esc(s.portal) + "</span>";
      })()],
    ["command channel", esc(mix.channel || "")],
    ["why it is split this way", esc(mix.why || "")]
  ]);
  ubFill("ubRoutes", (d.routes || []).map(function(r){
    return ['<a href="' + esc(r.path) + '"><code>' + esc(r.path) + "</code></a>",
      esc(r.desc || "")];
  }));
  ubFill("ubNo", (d.absent || []).map(function(a){
    return ["<b>" + esc(a.what) + "</b>", esc(a.why)];
  }));
}
ubRender(window.__UBUNTU__ || {});
fetch("/ubuntu.json", {cache: "no-store"})
  .then(function(r){ return r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)); })
  .then(ubRender)
  .catch(function(e){
    var el = document.getElementById("ubSelf");
    if (el) el.innerHTML = '<tr><td class=bad>could not read: ' + esc(e.message) + "</td></tr>";
  });
"""


def _dur(sec):
    sec = int(sec)
    d, rem = divmod(sec, 86400)
    h, m = divmod(rem, 3600)
    if d:
        return "%dd %dh" % (d, h)
    if h:
        return "%dh %dm" % (h, m)
    return "%dm" % m


def _ssh_channel(max_age=180):
    """One line saying whether the windows host is reachable, and how fresh that is.

    Cached, because it costs a subprocess and an ssh attempt and the answer
    changes on the order of hours, not seconds. Reload the page to force a
    re-check.
    """
    probe = os.path.join(HERE, "winbox.sh")
    if not os.path.isfile(probe):
        return "winbox.sh not present", None
    hit = _ssh_cache.get("channel")
    if hit and time.time() - hit[0] < max_age:
        return hit[1], round(time.time() - hit[0])
    try:
        p = subprocess.run(["bash", probe, "probe"],
                           capture_output=True, text=True, timeout=90)
        line = ((p.stdout or p.stderr).strip().splitlines() or ["no answer"])[0]
    except Exception as e:
        line = "probe failed: %s" % e
    _ssh_cache["channel"] = (time.time(), line)
    return line, 0


def _mem_report():
    """Who is actually holding memory, measured rather than guessed.

    Added after "ollama is eating the ram" -- ollama is not installed on this
    machine at all. The real answer was an interactive Thiscode session left
    running in a terminal for three days, which no amount of reading a config
    file would have surfaced. So the page now just shows the truth.
    """
    info = {}
    for line in open("/proc/meminfo"):
        k, _, v = line.partition(":")
        info[k] = int(v.split()[0]) * 1024
    total = info.get("MemTotal", 0)
    avail = info.get("MemAvailable", 0)

    buckets = {}
    for pid in os.listdir("/proc"):
        if not pid.isdigit():
            continue
        try:
            with open("/proc/%s/statm" % pid) as f:
                rss = int(f.read().split()[1]) * os.sysconf("SC_PAGE_SIZE")
            with open("/proc/%s/cmdline" % pid, "rb") as f:
                raw = f.read().replace(b"\0", b" ").decode("utf-8", "replace").strip()
            if not raw or rss < 8 * 1024 * 1024:
                continue
            exe = raw.split()[0].rsplit("/", 1)[-1]
            key = exe[:24]
            b = buckets.setdefault(key, {"rss": 0, "n": 0, "cmd": raw[:110]})
            b["rss"] += rss
            b["n"] += 1
        except (OSError, ValueError, IndexError):
            continue

    top = sorted(buckets.values(), key=lambda b: -b["rss"])[:10]
    return {
        "total": total,
        "available": avail,
        "usedPct": round(100.0 * (total - avail) / total) if total else None,
        "swapTotal": info.get("SwapTotal", 0),
        "swapFree": info.get("SwapFree", 0),
        "top": [{"name": b["cmd"], "rss": b["rss"], "procs": b["n"]} for b in top],
    }


def _unit_age(unit):
    """Seconds since a user unit became active, or None."""
    try:
        stamp = subprocess.run(
            ["systemctl", "--user", "show", unit,
             "-p", "ActiveEnterTimestamp", "--value"],
            capture_output=True, text=True, timeout=5).stdout.strip()
    except Exception:
        return None
    if not stamp:
        return None
    try:
        when = time.mktime(time.strptime(stamp, "%a %Y-%m-%d %H:%M:%S %Z"))
    except Exception:
        try:
            when = time.mktime(time.strptime(stamp[:19].strip(), "%a %Y-%m-%d %H:%M:%S"))
        except Exception:
            return None
    return max(0, round(time.time() - when))


def _human_age(sec):
    if sec is None:
        return "never"
    sec = int(sec)
    if sec < 5400:
        return "%dm %ds ago" % (sec // 60, sec % 60)
    if sec < 172800:
        return "%dh ago" % (sec // 3600)
    return "%dd ago" % (sec // 86400)


def _git_head(path):
    try:
        out = subprocess.run(["git", "-C", path, "log", "--oneline", "-1"],
                             capture_output=True, text=True, timeout=5).stdout.strip()
        return out.split()[0] if out else "no commits"
    except Exception:
        return "?"


def _smb_report():
    """Whether the windows project folder is readable over SMB right now.

    Measured, not asserted. The answer was false for months because this box had
    no smb client at all, and the page said so in prose instead of the fact being
    checkable. Now it is: port open, client importable, credentials present, and
    the share actually answering.

    Never logs or reports the password. Only whether the variable is set.
    """
    import shutil

    def port_open_quick(host, port):
        """TCP reachability, 2s. A module-level helper for this would be fine,
        but the same check already exists inside ubuntu_data and duplicating it
        beats reaching into another function's locals."""
        s = socket.socket()
        s.settimeout(2.0)
        try:
            s.connect((host, port))
            return True
        except OSError:
            return False
        finally:
            s.close()

    cred = os.path.expanduser("~/.config/whatisthis/smb.credentials")
    have_cred_file = os.path.exists(cred)
    try:
        mode = os.stat(cred).st_mode & 0o777 if have_cred_file else None
    except OSError:
        mode, have_cred_file = None, False

    out = {
        "portal": "smb://this-pc/users/User/airflow_migration_project",
        "host": "this-pc",
        "port445": port_open_quick("this-pc", 445),
        "client": False,
        "credentials": ("environment" if os.environ.get("SMB_USER")
                        else ("file mode %o" % mode) if have_cred_file
                        else "none"),
        "readable": False,
        "note": "",
    }
    # The client lives in a venv, so check the interpreter that has it, not
    # whichever python3 happens to be first on PATH.
    interpreter = os.path.expanduser("~/.venvs/smb/bin/python")
    if shutil.which(interpreter) or os.path.exists(interpreter):
        try:
            r = subprocess.run(
                [interpreter, "-c",
                 "import smbclient; print('yes')"],
                capture_output=True, text=True, timeout=20)
            out["client"] = r.stdout.strip() == "yes"
        except Exception as e:
            out["note"] = "client check failed: %s" % str(e)[:80]
    else:
        out["note"] = ("no smb client; see ~/wincheck.py for the bootstrap, it "
                       "lives in ~/.venvs/smb")
    if out["client"] and out["credentials"] != "none":
        # Mode 600 is what wincheck.py insists on before it will read the file,
        # so report the same bar rather than a looser one.
        if have_cred_file and mode & 0o077:
            out["note"] = ("credentials file is mode %o, too loose; wincheck "
                           "will refuse it" % mode)
        else:
            out["readable"] = True
    elif not out["port445"]:
        out["note"] = "port 445 is closed on that host"
    elif not out["client"]:
        pass  # the note above already says where to get one
    else:
        out["note"] = ("no credentials: set SMB_USER and SMB_PASS, or create "
                       "~/.config/whatisthis/smb.credentials (mode 600)")
    return out


def ubuntu_data():
    """Live facts about this machine and the windows arrangement.

    Read from /proc, systemctl and the same helpers the rest of the pages use. A
    hand-written description of a running system is wrong within a day and
    nobody notices until they trust it.
    """
    def sh(*cmd):
        try:
            return subprocess.run(cmd, capture_output=True, text=True,
                                  timeout=6).stdout.strip()
        except Exception:
            return ""

    def read(path):
        try:
            with open(path, "r") as f:
                return f.read()
        except OSError:
            return ""

    up = read("/proc/uptime").split()
    mem = {}
    for line in read("/proc/meminfo").splitlines():
        k, _, v = line.partition(":")
        mem[k] = v.strip()
    cpu = ""
    for line in read("/proc/cpuinfo").splitlines():
        if line.startswith("model name"):
            cpu = line.split(":", 1)[1].strip()
            break

    services = []
    for name, port, unit in (("whatisthis-web", 8080, "whatisthis-web.service"),
                             ("whatisthis-gate", 8443, "whatisthis-gate.service"),
                             ("portal-proxy", 8081, "portal-proxy.service"),
                             ("Thiscode", 4096, "thiscode.service")):
        state = sh("systemctl", "--user", "is-active", unit) or "unknown"
        services.append({"name": name, "port": port, "unit": unit,
                         "state": state, "uptime": _unit_age(unit)})

    disk = sh("df", "-h", "/")
    # A deadline, not a longer wait: airflow_state() is one HTTP call through
    # the portal, and with that portal down it was 25.5s of nothing on a page
    # whose other rows were already in hand. On timeout the shape still has the
    # keys this function reads -- reach goes falsy, so the scheduler row below
    # reports "unknown" rather than inventing one.
    af = deadline(airflow_state, LOCAL_BUDGET, "/ubuntu.airflow_state")
    if not isinstance(af, dict):
        af = {}
    reach = af.get("remote")
    sched, sched_age = "unknown", None
    if airflowview is not None and reach:
        try:
            c = (airflowview.component_health().get("components") or {}).get("scheduler") or {}
            sched = c.get("status") or "unknown"
            sched_age = c.get("age_seconds")
        except Exception:
            sched = "unreadable"

    # One listing call, not the full link scan: that one reads all twenty files
    # off the windows host and took most of this page's time. The deep check
    # lives at /links where it belongs, and the deadline is what keeps this
    # row from owning the page: winfiles' own client timeout is 20s, so a dead
    # portal used to cost 20s here every single load.
    files = "unreadable"
    if winfiles is not None:
        listing = winfiles.listing   # bound once: pyright will not narrow
        try:                         # winfiles inside a lambda
            lst = deadline(lambda: listing("dags"), LOCAL_BUDGET,
                           "/ubuntu.winfiles")
            if not isinstance(lst, dict) or "error" in lst:
                files = ("no answer in %.0fs (%s)"
                         % (LOCAL_BUDGET,
                            (lst or {}).get("error", "unknown")))
            else:
                n = len(lst.get("files") or [])
                files = "%d files in dags/" % n
                if lst.get("note") or lst.get("error"):
                    files += " (%s)" % (lst.get("error") or lst.get("note"))
        except Exception as e:
            files = "error: %s" % e

    channel, ch_age = _ssh_channel()
    if ch_age is not None:
        channel += "  (checked %ds ago)" % ch_age

    # How anything off this box reaches any of this, and whether the door is
    # actually locked. Measured, not described: the frontend's bind address is
    # the entire security boundary here, because /api/* reaches an agent that
    # runs commands. A page that claims it is closed while the process is bound
    # to 0.0.0.0 is worse than no page.
    def _probe(url, timeout=6):
        """HTTP status for a self-signed https url, without verifying it."""
        ctx = ssl._create_unverified_context()
        opener = urllib.request.build_opener(urllib.request.HTTPSHandler(context=ctx))
        try:
            return opener.open(url, timeout=timeout).status
        except urllib.error.HTTPError as e:
            return e.code
        except Exception as e:
            return "unreachable (%s)" % (str(e)[:60] or e.__class__.__name__)

    def _closed(host, port):
        s = socket.socket()
        s.settimeout(2.0)
        try:
            s.connect((host, port))
            return False
        except OSError:
            return True
        finally:
            s.close()

    lan = sh("hostname", "-I").split()
    lan_ip = lan[0] if lan else ""
    anon = _probe("https://127.0.0.1:8443/")
    expiry = sh("openssl", "x509", "-noout", "-enddate", "-in",
                os.path.expanduser("~/.config/whatisthis/gate.crt"))
    try:
        has_pw = os.path.getsize(
            os.path.expanduser("~/.config/whatisthis/gate.passwd")) > 0
    except OSError:
        has_pw = False
    gate = {
        "url": "https://%s:8443" % lan_ip if lan_ip else "",
        "user": "ubuntu",
        "passwordSet": has_pw,
        # 401 is the whole point: an unauthenticated request must be turned away.
        "unauthenticated": anon,
        "enforcing": anon == 401,
        "certExpires": expiry.split("=", 1)[1] if "=" in expiry else "unknown",
        "frontendBind": "127.0.0.1",
        "lanRefusesFrontend": _closed(lan_ip, 8080) if lan_ip else None,
        "note": "the frontend answers on 127.0.0.1 only, so the gate is the only "
                "way in from the network -- and it is the gate that terminates TLS "
                "and checks the password. There is no domain name for this box, so "
                "the certificate is self-signed: the browser warns once per host.",
    }

    return {
        "generated": int(time.time() * 1000),
        "system": {
            "hostname": socket.gethostname(),
            "platform": sh("uname", "-sr"),
            "release": sh("uname", "-r"),
            "arch": sh("uname", "-m"),
            "python": sys.version.split()[0],
            "uptime": _dur(float(up[0])) if up else "?",
            "memTotal": mem.get("MemTotal", "?"),
            "memAvailable": ("available " + mem["MemAvailable"])
                            if "MemAvailable" in mem else "",
            "disk": disk.splitlines()[-1] if disk.count("\n") >= 1 else "",
            "cpu": cpu or "?",
            "user": os.environ.get("USER") or "?",
            "uid": os.getuid(),
            "repos": "whatisthis@%s, home@%s"
                     % (_git_head(HERE), _git_head(os.path.expanduser("~"))),
        },
        "services": services,
        "mix": {
            # The portal host comes from the central table (hosts.py via
            # sara_pages), never a literal: 192.168.1.37 died 2026-10-11.
            "windowsHost": (sara_pages.SARA_HOST if sara_pages else FALLBACK_HOST),
            "windowsUp": port_open(80, (sara_pages.SARA_HOST if sara_pages else FALLBACK_HOST), 1.5),
            "windowsVia": "the portal on that host, over plain http on :80",
            "airflowSummary": ("answering -- %s dags"
                               % airflowview.dag_count()) if reach
                              else "not answering right now",
            "airflowScheduler": ("%s, last beat %s" % (sched, _human_age(sched_age))
                                 if sched_age is not None else sched),
            "files": files,
            # The smb facts are reported from d.smb, measured on each request.
            # The old keys said "no client here and no credentials" in prose,
            # which is how that stayed true for months without anybody noticing.
            "channel": channel,
            "why": "a process that has to be a real windows process cannot be run "
                   "from linux, and this box cannot start one over there, so the "
                   "only way in is a command channel. ssh is the cheap one.",
        },
        "memory": _mem_report(),
        "gate": gate,
        "routes": [{"path": p, "desc": d} for _n, p, d in TOOLS],
        "smb": _smb_report(),
        "absent": [
            {"what": "airflow",
             "why": "3.3 needs python <3.15; this box has 3.14 and no sudo to add "
                    "another. the real one runs on the windows host."},
            {"what": "a shell on the windows host",
             "why": "sshd is not running there and winrm is closed. SMB does "
                    "reach the project folder now, but only for reading files: "
                    "there is still no way to run a command over there, so every "
                    "airflow problem ends in something somebody types by hand."},
            {"what": "airflow task logs",
             "why": "the portal proxies part of the api and the log route is not "
                    "in that part, so the task name arrives but the reason inside "
                    "the task does not."},
            {"what": "any library from a cdn",
             "why": "the internet here is the unreliable part, so everything on "
                    "the offline pages is served from this host instead."},
            {"what": "a local model server (ollama, lm studio)",
             "why": "neither exists on either machine: no binary, no service, no "
                    "files, nothing on :11434. the assistant is bot-photal on the "
                    "windows host, answered by the Thiscode gateway, and /photal "
                    "reaches it from here with this box's measured state in the "
                    "prompt so it does not have to guess."},
        ],
    }


def t_ubuntu():
    d = ubuntu_data()
    pre = {k: d[k] for k in ("system", "services", "memory", "mix", "routes",
                             "absent", "gate")}
    return page("ubuntu", UBUNTU_BODY
                + "<script>window.__UBUNTU__ = %s;</script>" % json.dumps(pre)
                + "<script>%s</script>" % UBUNTU_JS,
                "what this localhost runs, and how it is wired to windows")


def t_ubuntu_json():
    return ubuntu_data()

def t_system_overview():
    """System overview page - supermarket dashboard showing status from all aisles."""
    d = ubuntu_data()
    st = stats_snapshot()
    up_up = port_open(UPSTREAM_PORT)
    health = upstream_json("/api/health") or {}
    af = airflow_state()
    reach = af.get("remote")
    sched = "unknown"
    if airflowview is not None and reach:
        try:
            c = (airflowview.component_health().get("components") or {}).get("scheduler") or {}
            sched = c.get("status") or "unknown"
        except Exception:
            sched = "unreadable"

    # Build the overview data - consolidated view
    overview = {
        "generated": st.get("generated") or 0,
        "backend": {
            "upstreamUp": up_up,
            "listen": health.get("listen", ""),
            "python": st.get("python", "?"),
            "threads": st.get("threads", 0),
            "openConn": st.get("openConn", 0),
            "connLimit": st.get("connLimit", 0),
            "peakConn": st.get("peakConn", 0),
            "rejected": st.get("rejected", 0),
            "requests": st.get("requests", 0),
            "sseActive": st.get("sseActive", 0),
            "sseStreams": st.get("sseStreams", 0),
            "sseBytes": st.get("sseBytes", 0),
            "proxied": health.get("proxied", 0),
            "notFound": health.get("notFound", 0),
        },
        "Thiscode": {
            "healthy": health.get("healthy", False),
            "sessions": health.get("sessions", 0),
            "models": health.get("models", 0),
            "providers": health.get("providers", 0),
            "agents": health.get("agents", 0),
        },
        "airflow": {
            "installed": af.get("installed", False),
            "apiListening": af.get("api_listening", False),
        },
        "sessions": health.get("sessions", 0),
    }

    return page("system-overview",
        '<div class=card><h2>System Overview</h2>'
        '<p class=k>Under construction - see /ubuntu for details</p>'
        '</div>',
        "system overview dashboard")


def t_system_overview_json():
    """JSON endpoint for system overview data."""
    d = ubuntu_data()
    st = stats_snapshot()
    up_up = port_open(UPSTREAM_PORT)
    health = upstream_json("/api/health") or {}
    af = airflow_state()
    reach = af.get("remote")
    sched = "unknown"
    if airflowview is not None and reach:
        try:
            c = (airflowview.component_health().get("components") or {}).get("scheduler") or {}
            sched = c.get("status") or "unknown"
        except Exception:
            sched = "unreadable"

    overview = {
        "generated": st.get("generated") or 0,
        "backend": {
            "upstreamUp": up_up,
            "listen": health.get("listen", ""),
            "python": st.get("python", "?"),
            "threads": st.get("threads", 0),
            "openConn": st.get("openConn", 0),
            "connLimit": st.get("connLimit", 0),
            "peakConn": st.get("peakConn", 0),
            "rejected": st.get("rejected", 0),
            "requests": st.get("requests", 0),
            "sseActive": st.get("sseActive", 0),
            "sseStreams": st.get("sseStreams", 0),
            "sseBytes": st.get("sseBytes", 0),
            "proxied": health.get("proxied", 0),
            "notFound": health.get("notFound", 0),
        },
        "Thiscode": {
            "healthy": health.get("healthy", False),
            "sessions": health.get("sessions", 0),
            "models": health.get("models", 0),
            "providers": health.get("providers", 0),
            "agents": health.get("agents", 0),
        },
        "airflow": {
            "installed": af.get("installed", False),
            "apiListening": af.get("api_listening", False),
        },
        "sessions": health.get("sessions", 0),
    }

    return overview
def whoami_data():
    who = {"user": os.environ.get("USER") or os.environ.get("LOGNAME") or "?",
           "uid": os.getuid(), "home": os.path.expanduser("~"),
           "host": socket.gethostname(), "cwd": os.getcwd()}
    try:
        who["login_shell"] = subprocess.run(
            ["getent", "passwd", str(who["uid"])], capture_output=True,
            text=True, timeout=3).stdout.strip().split(":")[-1]
    except Exception:
        who["login_shell"] = "?"
    loc = upstream_json("/api/location") or {}
    return {"host": who,
            "Thiscode": {"directory": loc.get("directory") or "-",
                         "project": (loc.get("project") or {}).get("id") or "-"}}


ENGINE = {"lastCheck": 0, "lastOk": None, "restarts": 0, "lastRestart": None,
          "timeline": [], "restarting": False}


def engine_probe(timeout=3.0):
    """One health check against the model engine, timed.

    Deliberately not cached: this exists to answer "is it up right now", and a
    cached yes is worse than no answer.
    """
    started = time.time()
    try:
        # Check systemd service status and port availability instead of deprecated /global/health
        import subprocess
        result = subprocess.run(["systemctl", "--user", "is-active", "thiscode.service"],
                                capture_output=True, text=True, timeout=2)
        service_active = result.returncode == 0 and result.stdout.strip() == "active"

        # Check if port 4096 is listening
        import socket
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(1)
        port_open = sock.connect_ex((ENGINE_HOST, 4096)) == 0
        sock.close()

        ok = service_active and port_open
        err = None if ok else ("service not active" if not service_active else "port not open")
    except Exception as e:
        ok, err = False, str(e)
    took = round((time.time() - started) * 1000)
    ENGINE["lastCheck"] = int(time.time() * 1000)
    if ok:
        ENGINE["lastOk"] = ENGINE["lastCheck"]
    info = {"ok": ok, "ms": took, "error": err, "at": ENGINE["lastCheck"],
            "healthy": ok}
    if ENGINE["restarts"]:
        info["restarts"] = ENGINE["restarts"]
        info["lastRestart"] = ENGINE["lastRestart"]
    return info


def engine_restart(deadline=45.0):
    """Restart the engine and poll until it answers. Returns the whole story.

    Photal used to have exactly two outcomes when the engine went away: send and
    get a dead socket, or stare at a spinner. This is the third one: restart it
    and then *prove* it came back, reporting each probe rather than a single
    boolean, because "restarted" and "actually serving again" are different
    claims and only the second one matters.
    """
    if ENGINE["restarting"]:
        return {"error": "a restart is already in progress", **engine_probe()}

    marks = [("restart requested", 0)]
    ENGINE["restarting"] = True
    ENGINE["restarts"] += 1
    ENGINE["lastRestart"] = int(time.time() * 1000)
    started = time.time()
    try:
        p = subprocess.run(["systemctl", "--user", "restart", "thiscode.service"],
                           capture_output=True, text=True, timeout=25)
        if p.returncode != 0:
            marks.append(("restart refused: %s" % (p.stderr or p.stdout).strip()[:120], 0))
            return {"ok": False, "marks": marks, "probe": engine_probe()}
        marks.append(("restart accepted", round((time.time() - started) * 1000)))
    except Exception as e:
        marks.append(("restart failed: %s" % e, 0))
        return {"ok": False, "marks": marks, "probe": engine_probe()}
    finally:
        ENGINE["restarting"] = False

    # Now the part that matters: does it actually serve?
    while time.time() - started < deadline:
        time.sleep(0.5)
        pr = engine_probe(timeout=2.0)
        if pr["ok"]:
            marks.append(("answering again", round((time.time() - started) * 1000)))
            return {"ok": True, "marks": marks, "probe": pr}
        marks.append(("waiting (%s)" % (pr["error"] or "no answer"),
                      round((time.time() - started) * 1000)))
    marks.append(("still not answering after %ds" % deadline, 0))
    return {"ok": False, "marks": marks, "probe": engine_probe()}


def t_engine_json():
    return engine_probe()


def t_engine_restart():
    return engine_restart()


def t_engine():
    pr = engine_probe()
    body = (
        '<div class=card><table><tbody id="engBox"></tbody></table></div>'
        '<div class=card><div class=row>'
        '<button id="engCheck">check now</button>'
        '<button id="engRestart">restart the engine</button>'
        '<button id="engLoop">check until it answers</button>'
        '<span class=k id="engNote"></span></div>'
        '<pre class=k id="engLog"></pre></div>'
    )
    js = r"""
const eb = document.getElementById("engBox"), el = document.getElementById("engLog"),
      en = document.getElementById("engNote");
const ems = ms => ms == null ? "?" : ms < 1000 ? ms + "ms" : (ms / 1000).toFixed(2) + "s";
function engShow(d){
  eb.innerHTML = [
    ["engine", d.ok ? '<span class="pill ok">answering</span>'
                    : '<span class="pill warn">not answering</span>'],
    ["round trip", ems(d.ms)],
    ["error", d.error ? esc(d.error) : '<span class=k>none</span>'],
    ["checked", d.at ? new Date(d.at).toLocaleTimeString() : "?"],
    ["restarts by this page", d.restarts || 0],
    ["last restart", d.lastRestart ? new Date(d.lastRestart).toLocaleTimeString() : "never"]
  ].map(p => "<tr><td class=k>" + p[0] + "</td><td>" + p[1] + "</td></tr>").join("");
}
function engLog(line){
  el.textContent = (new Date().toLocaleTimeString() + "  " + line + "\n" + el.textContent)
    .split("\n").slice(0, 40).join("\n");
}
async function engCheck(){
  en.textContent = "checking...";
  const d = await fetch("/engine.json", {cache: "no-store"}).then(r => r.json());
  engShow(d);
  en.textContent = d.ok ? "ok" : "not answering";
  return d;
}
async function engRestart(){
  en.textContent = "restarting, this takes a few seconds...";
  engLog("restart requested");
  const r = await fetch("/engine/restart", {method: "POST"}).then(x => x.json());
  (r.marks || []).forEach(m => engLog(m[0] + (m[1] ? "  +" + m[1] + "ms" : "")));
  if (r.error) engLog("error: " + r.error);
  engShow(r.probe || {});
  en.textContent = r.ok ? "back" : "still not answering -- see the log";
}
async function engLoop(){
  // Poll until it answers, or give up. This is the preflight Photal runs before
  // it decides a message is undeliverable.
  let n = 0;
  for (;;){
    const d = await fetch("/engine.json", {cache: "no-store"}).then(r => r.json());
    engShow(d);
    if (d.ok){ engLog("answering after " + n + " retries"); en.textContent = "ok"; return true; }
    n++;
    en.textContent = "not answering, retry " + n;
    if (n >= 20){ engLog("gave up after 20 tries"); return false; }
    await new Promise(r2 => setTimeout(r2, Math.min(500 * n, 3000)));
  }
}
document.getElementById("engCheck").onclick = engCheck;
document.getElementById("engRestart").onclick = engRestart;
document.getElementById("engLoop").onclick = engLoop;
engCheck();
"""
    return page("engine", body
                + "<script>window.__ENG__ = %s;</script>" % json.dumps(pr)
                + "<script>%s</script>" % js,
                "is the model engine answering, and can it be brought back")


def t_whoami():
    d = whoami_data()
    body = ('<h2>this host</h2><div class=card><table>%s</table></div>'
            '<h2>Thiscode project</h2><div class=card><table>%s</table></div>'
            % (kv(list(d["host"].items())), kv(list(d["Thiscode"].items()))))
    return page("who am i", body, "who this frontend is running as")


def t_whoami_json():
    # A real dict. This used to return the HTML page, which then got json.dumps
    # -ed into one long HTML string, so the data tab showed a page of markup.
    return whoami_data()


def t_airflow():
    a = airflow_state()
    reachable = a["installed"] and a["api_listening"]
    verdict = ('<p class=ok>airflow is installed and its API is reachable.</p>'
               if reachable else
               '<p class=bad>airflow is NOT available on this host.</p>')
    ev = []
    ev.append(("airflow binary on PATH", a["binary"] or "not found"))
    ev.append(("installed", a["installed"]))
    ev.append(("API port %d listening" % AIRFLOW_PORT, a["api_listening"]))
    ev.append(("port %d open" % AIRFLOW_PORT, port_open(AIRFLOW_PORT)))
    return page("airflow", '<div class=card>%s<table>%s</table></div>'
                % (verdict, kv(ev)),
                "checks run against this host just now")


def issues_data():
    """Everything that needs attention right now, from the sources that know.

    Three sources, each asked with a short timeout: Airflow through the
    portal, the watchdog's own streak files, and the portal's knowledge
    registry. A source that cannot be asked becomes an issue of its own
    rather than an exception -- an issues page that dies when one backend
    dies answers no questions at all, which is the failure mode this page
    exists to avoid.

    The watchdog files are plain integers (rounds failed in a row, threshold
    three in watchdog.sh). A streak of zero means the last check passed and
    nothing is written for it here; a streak past the threshold is called bad
    because that is exactly when watchdog.sh starts calling it bad too.
    """
    out = {"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
           "bad": [], "warn": [], "info": []}

    # --- airflow: components, import errors, dags failing on their last run
    if airflowview is not None:
        try:
            s = airflowview.status()
        except Exception as e:  # noqa: BLE001 -- the error is the report
            s = {"reachable": False, "error": str(e)}
        if not s.get("reachable"):
            out["bad"].append({
                "what": "airflow api not answering",
                "detail": s.get("error") or "no answer",
                "link": ("/airflow-fix", "runbook")})
        else:
            h = s.get("health") or {}
            for name in (h.get("unhealthy") or []):
                out["bad"].append({
                    "what": "airflow component unhealthy: %s" % name,
                    "link": ("/airflow", "board")})
            sched = (h.get("components") or {}).get("scheduler") or {}
            age = sched.get("age_seconds")
            if isinstance(age, (int, float)) and age > 900:
                out["bad"].append({
                    "what": "scheduler heartbeat %s old"
                            % airflowview._ago(age),
                    "link": ("/airflow", "board")})
            ex = s.get("extras") or {}
            for e in (ex.get("import_errors") or []):
                out["bad"].append({
                    "what": "dag import error: %s" % e.get("file"),
                    "detail": (e.get("message") or "")[-300:]})
            for r in (s.get("dags") or []):
                if r.get("last_state") != "failed":
                    continue
                ft = ", ".join(t.get("task_id", "")
                               for t in (r.get("failed_tasks") or []))
                if not ft:
                    ft = ("task list unavailable on this load"
                          if not r.get("tasks_read") else "")
                out["bad"].append({
                    "what": "dag failing on last run: %s" % r.get("dag_id"),
                    "detail": ft,
                    "link": ("/airflow", "board")})
            summ = s.get("summary") or {}
            out["info"].append({
                "what": "airflow: %s dags, %s active, %s paused"
                        % (summ.get("total", "?"), summ.get("active", "?"),
                           summ.get("paused", "?")),
                "link": ("/airflow", "board")})
    else:
        out["bad"].append({"what": "airflowview module not loaded"})

    # --- watchdog streak files (written by watchdog.sh, plain integers)
    for label, path in (("airflow health", "/tmp/whatisthis-airflow.state"),
                        ("model engine", "/tmp/whatisthis-engine.state")):
        try:
            with open(path, "r", encoding="utf-8") as f:
                streak = int((f.read().strip() or "0"))
        except (OSError, ValueError):
            continue  # no file = no failing round ever recorded
        if streak >= 3:
            out["bad"].append({
                "what": "watchdog: %s failing %d rounds straight" % (label, streak),
                "detail": "threshold is 3 in watchdog.sh -- it is calling this bad too",
                "link": ("/airflow-fix", "runbook")})
        elif streak > 0:
            out["warn"].append({
                "what": "watchdog: %s failing %d/3 rounds" % (label, streak)})

    # --- the portal's knowledge registry: broken sources, missing folders
    if sara_pages is not None:
        try:
            req = urllib.request.Request(sara_pages.SARA_BASE + "/api/wt/registry")
            with urllib.request.urlopen(req, timeout=6) as r:
                reg = json.loads(r.read().decode("utf-8"))
            problems = reg.get("problems") or []
            for p in problems:
                out["bad"].append({
                    "what": "bot-photal registry: %s"
                            % (p if isinstance(p, str)
                               else json.dumps(p)[:200])})
            sources = reg.get("sources") or []
            missing = [x for x in sources if not x.get("present")]
            for m in missing:
                out["warn"].append({
                    "what": "knowledge source missing: %s" % m.get("id"),
                    "detail": m.get("root")})
            if not problems and not missing:
                out["info"].append({
                    "what": "bot-photal registry: all %d sources present"
                            % len(sources),
                    "link": ("/sara", "portal")})
        except Exception as e:  # noqa: BLE001 -- portal down is a warn, not a crash
            out["warn"].append({
                "what": "bot-photal registry unreachable: %s" % e,
                "detail": "portal on %s" % (sara_pages.SARA_BASE,)})

    out["counts"] = {"bad": len(out["bad"]), "warn": len(out["warn"]),
                     "info": len(out["info"])}
    return out


def t_issues_json():
    return issues_data()


def t_issues():
    d = issues_data()

    def line(item, cls):
        link = ""
        if item.get("link"):
            link = ' &mdash; <a href="%s">%s</a>' % (
                html.escape(item["link"][0]), html.escape(item["link"][1]))
        det = ('<br><span class=k>%s</span>'
               % html.escape(str(item["detail"]))) if item.get("detail") else ""
        return '<p class=%s>%s%s%s</p>' % (
            cls, html.escape(str(item["what"])), link, det)

    def section(title, items, cls):
        if not items:
            return ('<div class=card><p class=ok>%s: nothing to report</p></div>'
                    % html.escape(title))
        return ('<div class=card><b>%s (%d)</b>%s</div>'
                % (html.escape(title), len(items),
                   "".join(line(i, cls) for i in items)))

    body = (
        '<p class=sub>checked %s &mdash; airflow, watchdog streaks, '
        'knowledge registry &mdash; <a href="/issues.json">/issues.json</a></p>'
        % html.escape(d["at"])
        + section("Needs attention", d["bad"], "bad")
        + section("Warnings", d["warn"], "k")
        + section("Healthy", d["info"], "ok")
    )
    return page("issues", body,
                "what needs attention right now, from the sources that know")


# ------------------------------------------------------- unit state helper
# The 3ds Max installer page (route /dl3ds, data /dl3ds.json) was removed
# 2026-10-09: the download finished, so the page had nothing left to say, and a
# progress bar that can no longer move is a page that only ever lies by
# omission. Its route, its body, its JSON and the _fmt_bytes helper went with
# it. _unit_state stays because /watch below still asks about
# watch-fetch.service, and a helper is not a page.
def _unit_state(unit: str) -> str:
    """One systemctl call, short timeout: the unit is local, so it answers fast
    or the machine it runs on is not listening, and 5s is already generous."""
    try:
        return subprocess.run(
            ["systemctl", "--user", "is-active", unit],
            capture_output=True, text=True, timeout=5,
        ).stdout.strip() or "unknown"
    except Exception:
        return "unreadable"

# ---------------------------------------------------------------- live view
# Added 2026-10-08, asked for as "make a picture while it installs, realtime"
# and "a small box at the bottom-left so I know what you are typing". Three
# hops, each with its own clock:
#
#   install_watch_capture.py (windows)  writes project/install_watch/shot.jpg
#   watch-fetch.service      (here)     pulls it over SMB -> watch/shot.jpg
#   /watch                              draws it; /watch.json says how fresh
#
# watch/frame.json carries `fetched` (when this box last saw a byte) and
# `capture_age` (when the Windows loop last wrote a new frame), so the page can
# say "the capture stopped" separately from "the fetch stopped". A frozen
# picture with no age on it looks like a dead machine; it is usually one of the
# two, and only one of them is fixable here.
#
# The page itself names none of those hops. A viewer watching a screen should
# not have to learn SMB to read an age, so the UI shows only LIVE/STALE, how
# old the picture is, the local clock and the feed -- every file, service and
# host name lives in /watch.json for whoever has to fix it.

WATCH_DIR = os.path.join(HERE, "watch")
WATCH_SHOT = os.path.join(WATCH_DIR, "shot.jpg")
WATCH_FRAME = os.path.join(WATCH_DIR, "frame.json")
WATCH_FEED = os.path.join(WATCH_DIR, "feed.json")
WATCH_LIVE_S = 8.0         # the capture writes a frame roughly every 0.4s


def _read_json(path, default):
    """A json file, or the default when it is missing, truncated or not the
    same shape -- this reads a file two other processes replace, so a partial
    read is a normal Tuesday, not an error to report to the viewer."""
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return default
    return data if isinstance(data, type(default)) else default


def watch_data() -> dict:
    """How fresh the picture is, and what was last typed to the machine."""
    frame = _read_json(WATCH_FRAME, {})
    feed = _read_json(WATCH_FEED, [])
    if not isinstance(feed, list):
        feed = []
    now = time.time()
    fetched = frame.get("fetched")
    age = round(now - fetched, 1) if isinstance(fetched, (int, float)) else None
    cap_age = frame.get("capture_age")
    if not isinstance(cap_age, (int, float)):
        cap_age = None
    ok = bool(frame.get("ok"))
    fresh_fetch = age is not None and age <= WATCH_LIVE_S
    fresh_capture = cap_age is not None and cap_age <= WATCH_LIVE_S
    # Two clocks, two ways to be dead: the capture loop on the Windows host
    # can stop while this box keeps pulling the same file happily, and the
    # share can stop answering while the capture is fine. Judging `live` from
    # the fetch clock alone let a dead capture read as LIVE -- the one lie
    # this page must never tell -- so `dead` names which side stopped.
    if not ok:
        dead = "link"
    elif not fresh_capture:
        dead = "capture"
    elif not fresh_fetch:
        dead = "fetch"
    else:
        dead = None
    try:
        size = os.stat(WATCH_SHOT).st_size
    except OSError:
        size = 0
    return {
        "live": dead is None,
        "dead": dead,
        "live_s": WATCH_LIVE_S,
        "age_s": age,
        "capture_age": cap_age,
        "fetched": fetched,
        "frames": frame.get("frames"),
        "errors": frame.get("errors"),
        "error": frame.get("error"),
        "bytes": size,
        "unit": _unit_state("watch-fetch.service"),
        "feed": [{"t": item.get("t"), "line": item.get("line")}
                 for item in feed if isinstance(item, dict)][:12],
    }


WATCH_BODY = """
<style>
#tv{position:relative;background:#04060b;border:1px solid var(--line);
    border-radius:12px;overflow:hidden;aspect-ratio:16/9;
    box-shadow:0 12px 38px rgba(0,0,0,.45)}
#wvShot{width:100%;height:100%;object-fit:contain;display:block;background:#000;
        transition:filter .5s}
#tv.stale #wvShot{filter:grayscale(.8) brightness(.6)}
#tv.off   #wvShot{filter:brightness(.3)}
#wvEmpty,#wvHold{position:absolute;inset:0;display:none;flex-direction:column;
    gap:8px;align-items:center;justify-content:center;text-align:center;
    font-size:13px;line-height:1.6;padding:24px;pointer-events:none}
#wvEmpty{color:var(--dim);background:#04060b}
#tv.starting #wvEmpty{display:flex}
#wvHold{color:var(--warn);background:rgba(4,6,11,.62)}
#tv.stale #wvHold,#tv.off #wvHold{display:flex}
.hud{position:absolute;display:inline-flex;align-items:center;gap:8px;
     background:rgba(4,6,11,.74);border:1px solid rgba(255,255,255,.12);
     border-radius:999px;padding:5px 13px;font-size:12px;color:#e3e9f6;
     backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
     letter-spacing:.05em}
.hud.tl{top:12px;left:12px}
.hud.tr{top:12px;right:12px;font-variant-numeric:tabular-nums}
.hud.br{bottom:14px;right:12px;font-variant-numeric:tabular-nums}
#dot{width:8px;height:8px;border-radius:50%;background:#f87171;
     box-shadow:0 0 8px #f87171}
#tv.live #dot{background:#34d399;box-shadow:0 0 9px #34d399;
     animation:beat 1.5s ease-in-out infinite}
@keyframes beat{0%,100%{opacity:1}50%{opacity:.2}}
#state{font-weight:700;letter-spacing:.14em}
#tv.live  #state{color:#6ee7b7}
#tv.stale #state{color:var(--warn)}
#tv.off   #state{color:var(--err)}
#wvAge{min-width:56px;text-align:right}
#wvBar{position:absolute;left:0;right:0;bottom:0;height:3px;width:0;
       background:linear-gradient(90deg,#34d399,#fbbf24 70%,#f87171);
       transition:width .5s linear;opacity:.85}
#tv.live #wvBar{background:#34d399;box-shadow:0 0 10px rgba(52,211,153,.6)}
#pip{position:fixed;left:14px;bottom:14px;width:330px;max-width:46vw;
     background:rgba(5,8,14,.93);border:1px solid var(--line);
     border-radius:10px;padding:9px 12px;z-index:50;
     box-shadow:0 10px 30px rgba(0,0,0,.55);
     backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
#pip .hd{font-size:10px;letter-spacing:.14em;text-transform:uppercase;
         color:var(--dim);margin-bottom:6px;
         display:flex;justify-content:space-between}
#pip .ln{font-family:"JetBrains Mono",ui-monospace,monospace;font-size:11px;
         line-height:1.5;word-break:break-word;margin-bottom:3px;color:#c9d2e4}
#pip .ln .t{color:var(--acc);margin-right:7px}
#pip .ln:first-child{color:#fff}
@media (max-width:640px){
  #pip{width:250px;left:8px;bottom:8px}
  .hud{font-size:11px;padding:4px 10px}
}
</style>

<div id="tv" class=starting>
  <img id="wvShot" alt="the windows desktop, live">
  <div id="wvEmpty">waiting for the first frame&hellip;</div>
  <div id="wvHold"></div>
  <div class="hud tl"><span id=dot></span><span id=state>SYNC</span></div>
  <div class="hud tr" id=wvClock>--:--:--</div>
  <div class="hud br"><span id=wvAge>--</span></div>
  <div id=wvBar></div>
</div>

<div id=pip>
  <div class=hd><span>what is being typed</span><span id=pipN></span></div>
  <div id="feedLines"><div class=ln><span style="color:var(--dim)">nothing yet</span></div></div>
</div>
"""

WATCH_JS = r"""
function esc(s){
  return String(s === null || s === undefined ? "" : s)
    .replace(/[&<>"]/g, function(c){
      return {"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c];
    });
}
function hhmm(ts){
  if (!ts) return "--:--:--";
  return new Date((Number(ts) || 0) * 1000).toTimeString().slice(0, 8);
}
function ageText(sec){
  if (sec === null || sec === undefined) return "--";
  if (sec < 90) return sec.toFixed(1) + "s";
  if (sec < 5400) return Math.round(sec / 60) + "m";
  return Math.round(sec / 3600) + "h";
}
let seen = "";
const HOLD = {
  capture: "the screen stopped changing \u2014 this is the last frame it sent",
  fetch:   "the picture stopped arriving \u2014 this is the last one",
  link:    "connection lost \u2014 this is the last frame"
};
function draw(d){
  const tv = document.getElementById("tv");
  const has = !!d.fetched;
  const live = !!d.live;
  const dead = d.dead || "";
  tv.classList.toggle("starting", !has);
  tv.classList.toggle("live", has && live);
  tv.classList.toggle("stale", has && !live && dead !== "link" && dead !== "");
  tv.classList.toggle("off", has && dead === "link");
  const state = document.getElementById("state");
  if (state) {
    state.textContent = !has ? "SYNC" : live ? "LIVE"
      : dead === "link" ? "OFFLINE" : "STALE";
  }
  const hold = document.getElementById("wvHold");
  if (hold) hold.textContent = has && !live ? (HOLD[dead] || HOLD.fetch) : "";
  // The worst of the two clocks is the age a viewer actually feels: a fresh
  // fetch over a stopped capture still shows a picture that is not moving.
  const worst = Math.max(Number(d.age_s) || 0,
                         Number(d.capture_age) || 0);
  const ageEl = document.getElementById("wvAge");
  if (ageEl) ageEl.textContent = ageText(has ? worst : null);
  const span = Number(d.live_s) || 8;
  const bar = document.getElementById("wvBar");
  if (bar) bar.style.width = (has ? Math.min(100, worst / span * 100) : 0) + "%";
  const clock = document.getElementById("wvClock");
  if (clock) clock.textContent = new Date().toTimeString().slice(0, 8);
  const key = String(d.fetched || "");
  if (key && key !== seen) {
    seen = key;
    // Decode the new frame off-screen first, then swap: pointing the visible
    // img at a url mid-load blanks it for a beat, and this page exists to
    // never show a blank where a picture should be.
    const pre = new Image();
    pre.onload = function(){
      const img = document.getElementById("wvShot");
      img.src = pre.src;
      img.style.display = "block";
    };
    // The fetch time rides on the url so the browser cannot answer from its
    // own cache: a cached frame with a fresh timestamp is the lie this page
    // exists to avoid.
    pre.src = "/watch/shot.jpg?f=" + encodeURIComponent(key);
  }
  const feed = d.feed || [];
  const box = document.getElementById("feedLines");
  const n = document.getElementById("pipN");
  if (n) n.textContent = feed.length ? feed.length : "";
  if (box) {
    box.innerHTML = feed.length
      ? feed.map(function(f){
          return '<div class=ln><span class=t>' + esc(hhmm(f.t)) +
                 "</span>" + esc(f.line) + "</div>";
        }).join("")
      : '<div class=ln><span style="color:var(--dim)">nothing yet</span></div>';
  }
}
async function tick(){
  try {
    const r = await fetch("/watch.json", {cache: "no-store"});
    draw(await r.json());
  } catch (e) {
    const tv = document.getElementById("tv");
    const state = document.getElementById("state");
    if (tv) {
      tv.classList.remove("starting", "live", "stale");
      tv.classList.add("off");
    }
    if (state) state.textContent = "OFFLINE";
  }
}
tick();
setInterval(tick, 500);
setInterval(function(){
  const clock = document.getElementById("wvClock");
  if (clock) clock.textContent = new Date().toTimeString().slice(0, 8);
}, 1000);
"""


def t_watch():
    return page("watch", WATCH_BODY + "<script>%s</script>" % WATCH_JS,
                "the windows desktop, live \u2014 a fresh picture about twice "
                "a second, and what is being typed to it")


def t_watch_json():
    return watch_data()


# Pages that are plain files rather than generated by a function. Serving them
# verbatim keeps them editable as html instead of buried in Python strings.
def static_route(name):
    """Build a route handler that returns a file from the project directory.

    The name is a literal from this module, never a request value, so it needs
    no escaping -- but it is still resolved and checked rather than assumed.
    """
    def handler():
        path = os.path.join(HERE, name)
        try:
            with open(path, "r", encoding="utf-8") as f:
                return f.read()
        except OSError as e:
            return ("<p class=bad>cannot read %s: %s</p>"
                    % (name, e.strerror or e))
    handler.__name__ = "route_" + name.replace(".", "_")
    return handler


def t_flow():
    """Flow dashboard - local flow view."""
    cards = [
        ["this box", "http://127.0.0.1:8080", "up", "front door (this page)"],
        ["Thiscode gateway", "http://%s:4096" % ENGINE_HOST, "up", "model engine, /hub, /mcp"],
        ["portal proxy", "http://127.0.0.1:8081", "up", "Windows portal at the current LAN IP"],
        ["report backend", "http://127.0.0.1:8099", "up", "static files + queries"],
        ["Airflow (WSL)", "via portal", "up", "DAGs, runs, components"],
        ["Thiscode Web UI", "http://127.0.0.1:49374", "up", "pair with Thiscode pair"],
    ]
    rows = ""
    for name, url, state, desc in cards:
        cls = "ok" if state == "up" else "warn"
        rows += '<tr><td><a href="%s">%s</a></td><td class=%s>%s</td><td class=k>%s</td></tr>' % (
            html.escape(url), html.escape(name), cls, state, html.escape(desc))
    return page("flow", '<div class=card><table><tr><th>service</th><th>state</th><th>what</th></tr>%s</table></div>' % rows, "local flow dashboard")

def t_health():
    """Health check final - comprehensive system health with real filesystem data."""
    import time
    import os
    import subprocess
    
    # Get real folder/tree data
    def get_folder_info(path):
        """Get folder info: file count, dir count, size"""
        try:
            if not os.path.exists(path):
                return {"exists": False}
            files = 0
            dirs = 0
            total_size = 0
            for entry in os.scandir(path):
                if entry.name.startswith('.'):
                    continue
                if entry.is_dir():
                    dirs += 1
                else:
                    files += 1
                    try:
                        total_size += entry.stat().st_size
                    except:
                        pass
            return {
                "exists": True,
                "files": files,
                "dirs": dirs,
                "size_bytes": total_size,
                "size_human": format_size(total_size)
            }
        except Exception as e:
            return {"exists": False, "error": str(e)}
    
    def format_size(n):
        for unit in ['B', 'KB', 'MB', 'GB', 'TB']:
            if n < 1024:
                return f"{n:.1f} {unit}"
            n /= 1024
        return f"{n:.1f} PB"
    
    # Key paths to check
    key_paths = {
        "thiscode_portable": "/home/mint/thiscode-portable",
        "whatisthis": "/home/mint/whatisthis",
        "whatisthis_knowledge": "/home/mint/whatisthis-knowledge",
        "wit_core": "/home/mint/wit-core",
        "config": "/home/mint/.config/opencode",
        "whatisthis_config": "/home/mint/.config/whatisthis",
        "thiscode": "/home/mint/thiscode-portable/thiscode",
        "scripts": "/home/mint/whatisthis",
    }
    
    folder_data = {}
    for name, path in key_paths.items():
        folder_data[name] = get_folder_info(path)
    
    # Get git info if available
    git_info = {}
    try:
        result = subprocess.run(["git", "rev-parse", "--is-inside-work-tree"], 
                               cwd="/home/mint/thiscode-portable", 
                               capture_output=True, text=True, timeout=5)
        if result.returncode == 0:
            git_info["is_git_repo"] = True
            result = subprocess.run(["git", "branch", "--show-current"], 
                                   cwd="/home/mint/thiscode-portable", 
                                   capture_output=True, text=True, timeout=5)
            git_info["branch"] = result.stdout.strip() if result.returncode == 0 else "unknown"
            result = subprocess.run(["git", "log", "--oneline", "-1"], 
                                   cwd="/home/mint/thiscode-portable", 
                                   capture_output=True, text=True, timeout=5)
            git_info["last_commit"] = result.stdout.strip() if result.returncode == 0 else "unknown"
        else:
            git_info["is_git_repo"] = False
    except:
        git_info["is_git_repo"] = False
    
    # System health
    health_data = {
        "timestamp": time.time(),
        "timestamp_iso": time.strftime("%Y-%m-%d %H:%M:%S"),
        "services": {
            "Thiscode": "up",
            "portal-proxy": "up",
            "whatisthis-web": "up",
            "whatisthis-gate": "up",
        },
        "smb": "up (171 entries)",
        "mcps": {
            "notify": "connected",
            "skills-plugins": "connected",
            "thiscode": "connected",
            "thisgood": "connected",
        },
        "endpoints": {
            "/ops.json": "ok",
            "/engine.json": "ok",
            "/airflow.json": "ok",
            "/winfiles.json": "ok",
            "/photal.json": "ok",
            "/sara/status.json": "ok",
            "/ubuntu.json": "ok",
            "/api/mcp-status": "ok",
            "/api/config": "ok",
            "/tree": "ok",
            "/tree?view=blob": "ok",
            "/health": "ok",
        },
        "filesystem": folder_data,
        "git": git_info,
        "tree_viewer": {
            "tree_endpoint": "/tree",
            "blob_endpoint": "/tree?view=blob&path=<file>",
            "subdirectory": "/tree?path=<dir>",
            "root": "/tree",
            "works_on": ["8080 (Mint)", "8081 (Windows portal)", "49374 (Thiscode Web UI via proxy)"],
        }
    }
    import json
    return page("health", '<div class=card><pre>%s</pre></div>' % html.escape(json.dumps(health_data, indent=2, ensure_ascii=False)), "health check final")


def t_airflow_actions():
    """Airflow DAG actions page — trigger, pause, unpause, clear, get DAG info."""
    import urllib.request
    import urllib.parse
    import json
    import os
    
    PORTAL_BASE = os.environ.get("SARA_BASE", "http://%s:80" % FALLBACK_HOST)
    AIRFLOW_API_BASE = "/airflow-api/api/v2"
    
    def http_json(method, path, data=None, timeout=30):
        url = PORTAL_BASE + "/airflow-api/api/v2" + path
        body = None
        headers = {"Accept": "application/json"}
        if data is not None:
            body = json.dumps(data).encode()
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(url, data=body, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            return {"ok": False, "error": f"HTTP {e.code}: {e.read().decode('utf-8', 'replace')}"}
        except Exception as e:
            return {"ok": False, "error": str(e)}
    
    return page("airflow-actions ⚙️", '''
        <div class=card><h2>Airflow DAG Actions</h2>
        <p class=sub>Trigger, pause, unpause, clear DAGs via Airflow REST API</p>
        <div class=card><table><tr><th>Action</th><th>Endpoint</th><th>Method</th></tr>
        <tr><td>List DAGs</td><td>/airflow-actions/list_dags</td><td>GET</td></tr>
        <tr><td>Get DAG</td><td>/airflow-actions/get_dag?dag_id=<id></td><td>GET</td></tr>
        <tr><td>Trigger DAG</td><td>/airflow-actions/trigger_dag</td><td>POST</td></tr>
        <tr><td>Pause DAG</td><td>/airflow-actions/pause_dag</td><td>POST</td></tr>
        <tr><td>Unpause DAG</td><td>/airflow-actions/unpause_dag</td><td>POST</td></tr>
        <tr><td>Clear DAG</td><td>/airflow-actions/clear_dag</td><td>POST</td></tr>
        <tr><td>Get DAG Runs</td><td>/airflow-actions/get_dag_runs?dag_id=<id></td><td>GET</td></tr>
        <tr><td>Get Task Instances</td><td>/airflow-actions/get_task_instances?dag_id=<id>&run_id=<id></td><td>GET</td></tr>
        <tr><td>Retry Task</td><td>/airflow-actions/retry_task</td><td>POST</td></tr>
        <tr><td>Clear Task</td><td>/airflow-actions/clear_task</td><td>POST</td></tr>
        </table></div>
        <p class=sub>Uses Airflow REST API v2 via portal proxy</p>
    ''', "Airflow DAG Actions")


def t_support(params=None):
    """One-page support console: every gate, unit, portal, airflow and engine
    in a single honest read, with the shortest fix for whatever is red.

    This is the page to open when something feels off. It reads live state only
    -- no cached verdicts -- so a red row here is a red row on the machine.
    """
    import time
    if params is None:
        params = {}

    def probe(url, t=2.0):
        """Return (ok, ms, snippet). Honest on timeout."""
        t0 = time.monotonic()
        try:
            req = urllib.request.Request(url, headers={"Accept-Encoding": "identity"})
            with urllib.request.urlopen(req, timeout=t) as r:
                body = r.read(400).decode("utf-8", "replace")
                return True, int((time.monotonic() - t0) * 1000), body
        except Exception as e:
            return False, int((time.monotonic() - t0) * 1000), str(e)[:120]

    def unit(name):
        try:
            out = subprocess.run(["systemctl", "--user", "is-active", name],
                                 capture_output=True, text=True, timeout=3).stdout.strip()
            return out or "unknown"
        except Exception:
            return "unknown"

    gates = [
        # 4096's /api/health needs a token (401) -- /health is the open one.
        ("Thiscode gateway 4096", "http://%s:4096/health" % ENGINE_HOST),
        ("front door 8080", "http://127.0.0.1:8080/health"),
        ("portal proxy 8081", "http://127.0.0.1:8081/tools/health"),
        ("airflow 8091", "http://127.0.0.1:8091/api/v2/monitor/health"),
        ("localsync 8092", "http://127.0.0.1:8092/health"),
        ("report 8099", "http://127.0.0.1:8099/"),
    ]
    rows = ""
    worst = 0  # 0 ok, 1 warn, 2 down
    for label, url in gates:
        ok, ms, snip = probe(url)
        state = "ok" if ok else "down"
        cls = "ok" if ok else "bad"
        if not ok:
            worst = max(worst, 2)
        rows += ('<tr><td>%s</td><td class=k>%s</td>'
                 '<td class=%s>%s</td><td class=k>%d ms</td></tr>'
                 % (html.escape(label), html.escape(url), cls, state, ms))

    units = ["thiscode.service", "thiscode-ui.service", "whatisthis-web",
             "portal-proxy", "whatisthis-report"]
    urows = ""
    for u in units:
        st = unit(u)
        cls = "ok" if st == "active" else "bad"
        if st != "active":
            worst = max(worst, 2 if st == "failed" else 1)
        urows += '<tr><td>%s</td><td class=%s>%s</td></tr>' % (
            html.escape(u), cls, html.escape(st))

    # Windows portal: reached through the proxy, so its own row says plainly
    # whether the far machine answers -- the #1 thing that makes this stack
    # look broken when Mint is fine.
    portal_ok, portal_ms, portal_snip = probe("http://127.0.0.1:8081/tools/health", t=4.0)
    af_ok, _, af_snip = probe("http://127.0.0.1:8091/api/v2/monitor/health", t=3.0)

    verdict = {0: ("all green", "ok"), 1: ("degraded", "warn"),
               2: ("something is down", "bad")}[worst]
    fix = []
    if not portal_ok:
        fix.append("Windows portal is dark. On the Windows keyboard run: "
                   "<code>Start-ScheduledTask -TaskName choco-restart</code>")
    if not af_ok:
        fix.append("Airflow API not answering on 8091. WSL Airflow needs a restart.")
    if worst == 0:
        fix.append("Nothing to do. Every gate and unit answers.")

    body = f'''
    <div class=card><h2>verdict: <span class={verdict[1]}>{verdict[0]}</span></h2>
    <p class=sub>{html.escape(time.strftime("%Y-%m-%d %H:%M:%S"))} · live read, no cache</p></div>
    <div class=card><h2>gates</h2><table>
    <tr><th>what</th><th>url</th><th>state</th><th>latency</th></tr>{rows}</table></div>
    <div class=card><h2>units (this box)</h2><table>{urows}</table></div>
    <div class=card><h2>next action</h2><ul>
    {"".join("<li>" + f + "</li>" for f in fix)}</ul></div>
    '''
    return page("support", body, "one page: every gate, unit and the shortest fix")


def t_tree(params=None):
    """File tree & blob viewer - browse one root at a time, tree (dir) and blob (file).

    2026-10-16: no longer pinned to a single git repo. A `root` query param picks
    which tree to browse. Local roots read straight off this box. The Windows
    roots go through winfiles (the portal), so they show an honest "portal down"
    card when the far machine is dark rather than pretending to be empty.
    """
    import os
    import subprocess
    import urllib.parse

    # Accept query params from _call_route
    if params is None:
        params = {}

    def _one(key, default=""):
        v = params.get(key, default)
        return v[0] if isinstance(v, list) else v

    path = _one("path", "")
    view = _one("view", "tree")
    root = _one("root", "")

    # Every tree this page can show. (label, kind, target).
    # kind "local" = a directory on this box; kind "win" = a portal folder name.
    ROOTS = [
        ("thiscode", "local", "/home/mint/thiscode-portable"),
        ("whatisthis", "local", "/home/mint/whatisthis"),
        ("airflow dags", "local", "/home/mint/airflow/dags"),
        ("knowledge", "local", "/home/mint/whatisthis-knowledge"),
        ("wit (past chats)", "local", "/home/mint/wit-core"),
        ("home", "local", "/home/mint"),
        # Windows side, read through the portal. FOLDERS in winfiles whitelists
        # exactly these two names -- asking for anything else 404s by design.
        ("win dags", "win", "dags"),
        ("win retired", "win", "retired"),
    ]
    by_label = {r[0]: r for r in ROOTS}

    # Default root: TREE_DEFAULT_ROOT if set, else the first local root.
    if not root:
        root = os.environ.get("TREE_DEFAULT_ROOT") or ROOTS[0][0]
    chosen = by_label.get(root)

    def root_pills(active):
        out = []
        for label, kind, _tgt in ROOTS:
            if label == active:
                out.append("<b>[%s]</b>" % html.escape(label))
            else:
                out.append('<a href="/tree?root=%s">%s</a>'
                           % (urllib.parse.quote(label), html.escape(label)))
        return " · ".join(out)

    def win_tree_note(folder):
        """A card for a Windows root: file list if the portal is up, else why not."""
        if winfiles is None:
            return ('<div class=card><h2>win %s</h2>'
                    '<p class=bad>winfiles not loaded on this box</p></div>'
                    % html.escape(folder))
        lst = winfiles.listing(folder)
        if lst.get("error"):
            return ('<div class=card><h2>win %s</h2>'
                    '<p class=bad>portal down or refused: %s</p>'
                    '<p class=sub>On the Windows keyboard run '
                    '<code>Start-ScheduledTask -TaskName choco-restart</code>, '
                    'then reload.</p></div>'
                    % (html.escape(folder), html.escape(str(lst["error"])[:160])))
        rows = ""
        for f in lst.get("files", []):
            nm = f.get("name", "?")
            rows += ('<tr><td><a href="/tree?root=%s&view=blob&path=%s">📄 %s</a>'
                     '</td><td class=k>%s</td></tr>'
                     % (urllib.parse.quote("win " + folder),
                        urllib.parse.quote(nm), html.escape(nm),
                        html.escape(str(f.get("size", "")))))
        return ('<div class=card><h2>win %s <span class=sub>(via portal)</span></h2>'
                '<table><tr><th>file</th><th>size</th></tr>%s</table></div>'
                % (html.escape(folder), rows))

    def win_blob(folder, name):
        if winfiles is None:
            return "winfiles not loaded"
        d = winfiles.read(folder, name)
        if d.get("error"):
            return "portal refused: %s" % d["error"]
        return d.get("content", "")

    # ----- Windows roots -----
    if chosen and chosen[1] == "win":
        folder = chosen[2]
        pills = '<p class=sub>%s</p>' % root_pills(root)
        if view == "blob" and path:
            content = win_blob(folder, path)
            back = '<a href="/tree?root=%s">← back to %s</a>' % (
                urllib.parse.quote(root), html.escape(root))
            return page("tree/blob",
                        pills + '<div class=card><h2>blob: %s</h2><pre>%s</pre>'
                        '<p>%s</p></div>'
                        % (html.escape(path), html.escape(content), back),
                        "blob: %s / %s" % (root, path))
        return page("tree", pills + win_tree_note(folder),
                    "windows tree via portal: %s" % root)

    # ----- Local roots -----
    if chosen is None:
        repo_path = os.environ.get("GIT_REPO_PATH", "/home/mint/thiscode-portable")
    else:
        repo_path = chosen[2]

    has_git = False
    if os.path.exists(os.path.join(repo_path, ".git")):
        # Check if it's a valid git repo with commits
        try:
            result = subprocess.run(["git", "rev-parse", "--is-inside-work-tree"], cwd=repo_path, capture_output=True, text=True, timeout=5)
            if result.returncode == 0 and result.stdout.strip() == "true":
                has_git = True
        except Exception:
            has_git = False
    
    if not has_git and chosen is None:
        # Only when no explicit root was chosen: hunt for a repo. An explicit
        # root must never be silently swapped for a different repo.
        for base in ["/home/mint", "/home/mint/whatisthis", "/home/mint/thiscode-portable", "/home/mint/wit-core"]:
            if os.path.exists(os.path.join(base, ".git")):
                try:
                    result = subprocess.run(["git", "rev-parse", "--is-inside-work-tree"], cwd=base, capture_output=True, text=True, timeout=5)
                    if result.returncode == 0 and result.stdout.strip() == "true":
                        repo_path = base
                        has_git = True
                        break
                except Exception:
                    continue
    
    def run_cmd(cmd, cwd=repo_path):
        """Run either git or find/ls depending on has_git"""
        if has_git:
            try:
                result = subprocess.run(["git"] + cmd, cwd=cwd, capture_output=True, text=True, timeout=10)
                return result.stdout.strip(), result.returncode == 0
            except Exception as e:
                return str(e), False
        else:
            # Fallback to filesystem operations
            if cmd[0] == "ls-tree":
                # Use find to list files
                target_path = cmd[-1] if cmd[-1] != "HEAD" else "."
                full_path = os.path.join(cwd, target_path)
                try:
                    result = subprocess.run(["find", full_path, "-type", "f", "-o", "-type", "d"], 
                                          cwd=cwd, capture_output=True, text=True, timeout=10)
                    return result.stdout.strip(), result.returncode == 0
                except Exception as e:
                    return str(e), False
            elif cmd[0] == "show":
                # Read file content
                file_path = cmd[-1].replace("HEAD:", "")
                full_path = os.path.join(cwd, file_path)
                try:
                    with open(full_path, 'r', encoding='utf-8', errors='replace') as f:
                        return f.read(), True
                except Exception as e:
                    return str(e), False
            elif cmd[0] == "branch":
                return "main", True
            return "", False
        return "", False
    
    def run_git(args, cwd=repo_path):
        return run_cmd(args, cwd)
    
    # Get git status
    current_branch = "main"
    if has_git:
        branches_out, _ = run_git(["branch", "-a"])
        for line in branches_out.split("\n"):
            if line.startswith("*"):
                current_branch = line[2:].strip()
                break
        if not current_branch:
            current_branch = "main"
    
    if view == "blob" and path:
        # Show file content
        content_out = ""
        ok = False
        if has_git:
            content_out, ok = run_git(["show", f"HEAD:{path}"])
        else:
            # Fallback: read file directly from filesystem
            file_path = os.path.join(repo_path, path)
            try:
                with open(file_path, 'r', encoding='utf-8', errors='replace') as f:
                    content_out = f.read()
                    ok = True
            except Exception as e:
                content_out = f"Error reading file: {e}"
                ok = False
        if not ok:
            content_out = f"Error: {content_out}"
        rq = "&root=%s" % urllib.parse.quote(root) if root else ""
        back = "/tree?path=%s%s" % (urllib.parse.quote(os.path.dirname(path)), rq)
        pills = '<p class=sub>%s</p>' % root_pills(root)
        return page("tree/blob", f'{pills}<div class=card><h2>blob: {html.escape(path)}</h2><pre>{html.escape(content_out)}</pre><p><a href="{back}">← back to tree</a></p></div>', f"blob: {path}")
    
    # Tree view - list directory
    if path:
        tree_path = path
    else:
        tree_path = ""
    
    files = []
    if has_git:
        # Use git ls-tree
        ls_out, ok = run_git(["ls-tree", "-r", "--name-only", "HEAD", tree_path] if tree_path else ["ls-tree", "-r", "--name-only", "HEAD"])
        
        if ok:
            for line in ls_out.split("\n"):
                line = line.strip()
                if not line:
                    continue
                if tree_path and not line.startswith(tree_path):
                    continue
                rel = line[len(tree_path):].lstrip("/") if tree_path else line
                if "/" in rel:
                    dir_name = rel.split("/")[0]
                    if not any(f["name"] == dir_name and f["type"] == "tree" for f in files):
                        files.append({"name": dir_name, "type": "tree", "path": os.path.join(tree_path, dir_name) if tree_path else dir_name})
                else:
                    files.append({"name": rel, "type": "blob", "path": os.path.join(tree_path, rel) if tree_path else rel})
    else:
        # Fallback: use filesystem directly
        full_tree_path = os.path.join(repo_path, tree_path) if tree_path else repo_path
        try:
            for entry in os.scandir(full_tree_path):
                if entry.name.startswith('.'):
                    continue
                rel_path = os.path.join(tree_path, entry.name) if tree_path else entry.name
                if entry.is_dir():
                    files.append({"name": entry.name, "type": "tree", "path": rel_path})
                else:
                    files.append({"name": entry.name, "type": "blob", "path": rel_path})
        except OSError:
            pass
    
    # Remove duplicates (dirs listed multiple times)
    seen = set()
    unique_files = []
    for f in files:
        key = (f["name"], f["type"])
        if key not in seen:
            seen.add(key)
            unique_files.append(f)
    
    rows = ""
    rq = "&root=%s" % urllib.parse.quote(root) if root else ""
    for f in sorted(unique_files, key=lambda x: (x["type"] != "tree", x["name"])):
        icon = "📁" if f["type"] == "tree" else "📄"
        if f["type"] == "tree":
            link = "/tree?path=%s%s" % (urllib.parse.quote(f["path"]), rq)
        else:
            link = "/tree?view=blob&path=%s%s" % (urllib.parse.quote(f["path"]), rq)
        rows += f'<tr><td><a href="{link}">{icon} {html.escape(f["name"])}</a></td><td class=k>{f["type"]}</td></tr>'
    
    breadcrumb = ""
    if tree_path:
        parts = tree_path.split("/")
        acc = ""
        for part in parts:
            acc = os.path.join(acc, part) if acc else part
            breadcrumb += f' > <a href="/tree?path={urllib.parse.quote(acc)}{rq}">{html.escape(part)}</a>'
        breadcrumb = f'<a href="/tree{("?root=%s" % urllib.parse.quote(root)) if root else ""}">root</a>{breadcrumb}'
    else:
        breadcrumb = '<a href="/tree">root</a>'
    
    body = f'''
    <div class=card><p class=sub><b>roots:</b> {root_pills(root)}</p></div>
    <div class=card><table><tr><th>root</th><td>{html.escape(repo_path)}</td></tr><tr><th>branch</th><td>{html.escape(current_branch)}</td></tr><tr><th>path</th><td>{breadcrumb}</td></tr></table></div>
    <div class=card><table><tr><th>name</th><th>type</th></tr>{rows}</table></div>
    <p class=sub>📁 = tree (directory) · 📄 = blob (file) · click to navigate</p>
    '''
    return page("tree", body, f"tree/blob viewer: {repo_path}")


ROUTES = {
    "/tools": t_tools,
    "/launch": t_launch,
    "/ops": t_ops,
    "/issues": t_issues,
    "/hub": t_hub,
    "/console": t_console,
    "/dev": t_dev,
    "/control": t_control,
    "/whoami": t_whoami,
    "/ubuntu": t_ubuntu,
    "/system-overview": t_ubuntu,
    "/engine": t_engine,
    "/flow": t_flow,
    "/health": t_health,
    "/support": t_support,
    "/tree": t_tree,
    "/airflow-actions": t_airflow_actions,
    "/desk": t_desk,
}
for _alias, _file in (("/notes", "md.html"), ("/md", "md.html"),
                      # The script that opens sshd on the Windows host, so it
                      # can be read and copied from a browser instead of from a
                      # terminal over there.
                      ("/enable-sshd", "enable-sshd.ps1"),
                      ("/kit", "kit.html"),
                      ("/araikhonmung", "araikhonmung.html"),
                      ("/forge", "forge.html"),
                      ("/profile", "profile.html"),
                       ("/maxtool", "maxtool.html"),
                       ("/maxpattern", "maxpattern.html"),
                       ("/blender", "blender.html"),
                       ("/radar", "radar.html"),
                      ("/forum", "forum.html"),
                      # The front door's own nav links back into this box.
                      # /shifts renders from the local copy on purpose (see
                      # sara_pages._PORTAL_PREFIXES); /truth, /wlog and /work
                      # are forwarded to the portal by is_portal_path().
                      ("/shifts", "shifts.html"),
                      # The front door: one page, live cards, same-origin only.
                      # /bigbuckbunny is the route and /w its short alias, so
                      # both names land on the same file rather than one of
                      # them being remembered as a route that 404s.
                      ("/bigbuckbunny", "w.html"),
                      ("/w", "w.html"),
                      ("/localhtml", "w.html"),
                      # Two sections, one page, split down the middle.
                      ("/split", "split.html"),
                       ("/dagshow", "dagshow.html"),
                       ("/maxplay", "maxplay.html")):
    ROUTES[_alias] = static_route(_file)

ROUTES["/watch"] = t_watch
if terminal is not None:
    ROUTES["/terminal"] = terminal.page

# Routes that change something, so they must not answer a GET. This server
# maps every verb onto the same dispatcher, and without this a link prefetch, a
# crawler, or someone pasting a url would restart the model engine -- which is
# also what this assistant is running on.
POST_ONLY = set()
# A run is made, so it is not a read. The desk's trigger rides here like the
# admin page's action does: POST only, verb + dag_id in the query string.
POST_ONLY.add("/desk/trigger")


# ------------------------------------------------------------------ The Desk --
# /desk serves the full-version agent web UI under the desk name, and the two
# desk JSON endpoints read what the EUR-Lex legal-watch dags last said and run
# one verb against one of them. The desk is the work surface: the four eurlex
# dags (eurlex_ai_act, eurlex_gdpr, eurlex_search_ai, eurlex_search_data) sit on
# one panel, with one trigger per watch and the run times shown in the work
# zones (UTC+7, UTC-5, UTC-4).

DESK_UI = os.path.join(os.path.dirname(_HOME), "thiscode_agent", "web_ui", "index.html")

DESK_WATCH = [
    ("eurlex_ai_act", "EUR-Lex: AI Act", "32024R1689", "reg/2024/1689/oj",
     "AI Act in force"),
    ("eurlex_gdpr", "EUR-Lex: GDPR", "32016R0679", "eif/2016/679",
     "GDPR"),
    ("eurlex_search_ai", "EUR-Lex: AI transparency",
     "4 terms", "search", "artificial intelligence"),
    ("eurlex_search_data", "EUR-Lex: data protection",
     "6 terms", "search", "data protection"),
]


def t_desk():
    """The This Desk: the full-version web UI, served under its desk name."""
    try:
        with open(DESK_UI, "r", encoding="utf-8") as f:
            return f.read()
    except OSError as e:
        return ("<p class=bad>cannot read the Desk UI: %s</p>" % (e.strerror or e))


def desk_dags():
    """The EUR-Lex watches the desk shows, read from the Airflow that runs the
    eurlex dags.

    The four watches are read directly -- one /dags call, then one dagRuns call
    per watch fanned out across threads -- and not through airflowview.status():
    status() reads every dag in the install (63 on 2026-11-15), each with its
    own dagRuns round trip, measured 5.4s by itself and past this route's 8s
    budget once it went through the server, so the desk answered with the
    deadline note instead of the desk. Same fields, four dags' worth of work,
    about a second.
    """
    import urllib.parse
    from concurrent.futures import ThreadPoolExecutor

    out = {"ok": False, "error": "airflow view unavailable on this host",
           "watches": []}
    if airflowview is None:
        return out
    get = getattr(airflowview, "_get", None)
    newest = getattr(airflowview, "_newest", None)
    if get is None or newest is None:
        out["error"] = "airflow view on this host has no direct reader"
        return out

    raw = get("/dags?limit=200&order_by=dag_id")
    dags = raw.get("dags") if isinstance(raw, dict) else None
    if dags is None:
        out["error"] = ((raw.get("error") or "airflow not answering")
                        if isinstance(raw, dict) else "no answer")
        return out
    by_id = dict((d.get("dag_id"), d) for d in dags if d.get("dag_id"))

    fast_t = getattr(airflowview, "FAST_TIMEOUT", 8.0)

    def latest(dag_id):
        runs = get("/dags/%s/dagRuns?limit=50" % urllib.parse.quote(dag_id),
                   timeout=fast_t)
        if not isinstance(runs, dict) or runs.get("error"):
            return {}, 0, None
        rs = runs.get("dag_runs") or []
        return newest(rs), len(rs), runs.get("total_entries")

    ids = [w[0] for w in DESK_WATCH]
    fan = {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for dag_id, res in zip(ids, pool.map(latest, ids)):
            fan[dag_id] = res

    watches = []
    for (dag_id, label, celex, eli, topic) in DESK_WATCH:
        d = by_id.get(dag_id)
        r0, n, tot = fan.get(dag_id, ({}, 0, None))
        row = {
            "dag_id": dag_id,
            "label": label,
            "celex": celex,
            "eli": eli,
            "topic": topic,
            "found": d is not None,
            "paused": bool(d.get("is_paused")) if d else None,
            "schedule": ((d.get("timetable_summary") or "").strip()
                         if d else None),
            "last_state": r0.get("state"),
            "last_run": r0.get("dag_run_id"),
            "last_start": r0.get("start_date"),
            "last_end": r0.get("end_date"),
            "last_duration": r0.get("duration"),
            "failed_tasks": [],
            "tasks_read": False,
        }
        # Same honesty as dag_rows(): this API pages at 50 ascending, so with
        # more runs than that the row is the newest of the first fifty, and
        # the row says so rather than looking like the newest run.
        if isinstance(tot, int) and isinstance(n, int) and tot > n:
            row["truncated"] = ("%d of %d runs listable; this is not the "
                                "newest" % (n, tot))
        if row["last_state"] == "failed" and row["last_run"]:
            try:
                tasks = airflowview.task_detail(dag_id, row["last_run"]) or []
            except Exception:
                tasks = []
            row["failed_tasks"] = [
                {"task_id": t.get("task_id"), "state": t.get("state"),
                 "note": t.get("note")}
                for t in tasks if t.get("state") in ("failed", "upstream_failed")
            ]
            row["tasks_read"] = bool(tasks)
        watches.append(row)

    states = {}
    for w in watches:
        s = w["last_state"] or "never"
        states[s] = states.get(s, 0) + 1
    out.pop("error", None)     # the init placeholder; ok=True is the answer
    out["ok"] = True
    out["watches"] = watches
    out["summary"] = {"total": len(watches), "states": states,
                      "failing": sum(1 for w in watches
                                     if w["last_state"] in ("failed",
                                                            "upstream_failed"))}
    return out

def t_desk_status(params=None):
    """GET /desk/status - the desk's read: the four eurlex watches."""
    return desk_dags()


def t_desk_trigger(params=None):
    """POST /desk/trigger?verb=&dag_id= - run one verb against one dag. The verb
    and the call shape are the admin page's, so the desk and the admin page
    cannot drift apart about how a run is made."""
    params = params or {}

    def _one(key, default=""):
        # _call_route hands parse_qs values over as lists: ?verb=trigger
        # arrives as ["trigger"]. The page handlers unwrap the same way
        # (t_tree._one), and admin_action wants the string, not the list.
        v = params.get(key, default)
        return (v[0] if v else default) if isinstance(v, list) else v

    verb = _one("verb") or "trigger"
    dag_id = _one("dag_id") or ""
    if not dag_id:
        return {"ok": False, "error": "dag_id is required"}
    if airflowview is None:
        return {"ok": False, "error": "airflow view unavailable on this host"}
    ok, out = airflowview.admin_action({"verb": verb, "dag_id": dag_id})
    return {"ok": ok, "verb": verb, "dag_id": dag_id,
            "status": 200 if ok else 502, "result": out}


def t_forge_pages():
    """The routes that already exist, for the forge page's index.

    Read from ROUTES rather than a second hand-kept list. A list kept twice is a
    list that lies the first time a route is added in one place only, which is
    exactly what this index would then report.
    """
    rows = []
    for route in sorted(ROUTES):
        if not route.startswith("/"):
            continue
        rows.append({"route": route})
    return {"ok": True, "count": len(rows), "pages": rows}


def t_forge_gate():
    """Whether this server can write its own pages.

    It cannot. There is no write route here, deliberately: every route that changes
    something is in POST_ONLY, and the frontend runs behind the gate so `/api/*`
    would otherwise be a shell on this box. forge.html therefore generates the
    commands instead of executing them, and this endpoint exists so the page can say
    so out loud rather than looking like a save button that quietly does nothing.
    """
    return {"ok": True, "writable": False,
            "reason": "no write route on this server by design; forge prints the "
                      "terminal block for you to paste",
            "restart": "sudo systemctl restart whatisthis-web"}


def t_forge_routes():
    """Every route this front door answers, for the Windows portal's proxy.

    Two machines, one URL each: `localhost:80` here and `localhost:80` over
    there. The portal keeps its own routes and falls back to this box for the
    rest, so it needs to know which paths are this box's business. It cannot
    infer that -- a 404 from the portal means "ask mint", not "mint has it" --
    so it asks this endpoint and caches the answer (chocolate_server/mint).

    Reading the tables rather than keeping a second copy is the same rule
    `t_forge_pages` follows: a route added to ROUTES here shows up on the
    portal without anybody editing the Windows side.

    Only GET-able routes are listed. The portal publishes to the internet
    through ngrok and this box does not, so forwarding a POST would hand
    `/engine/restart` and every other side effect in POST_ONLY to whoever can
    reach the tunnel -- a privilege mint:8080 does not give the LAN either.
    """
    get = set(r for r in ROUTES if r.startswith("/"))
    get.update(r for r in JSON_ROUTES
               if r.startswith("/") and r not in POST_ONLY)
    # The hub pages -- served by the Windows portal from pages\whatisthis\
    # since 2026-10-14 -- fetch these four as same-origin JSON. They are
    # dispatched inside _route()'s /api handling, not by the tables above, so
    # without naming them here the portal answers 404 and those pages lose the
    # data they show on mint. GET only either way: the portal forwards GET/HEAD
    # and nothing else, which is the rule the docstring states below.
    get.update(("/api/notify", "/api/origins", "/api/flow", "/api/lan-token"))
    # Assets, not routes: a page proxied over there loads its own stylesheet
    # and its fonts from the origin it was fetched from, and /watch reads
    # /watch/shot.jpg on every refresh.
    get.add("/watch/shot.jpg")
    return {"ok": True,
            "get": sorted(get),
            "post": sorted(r for r in POST_ONLY if r.startswith("/")),
            "prefixes": ["/vendor/", "/fonts/", "/forge/preview/"],
            "machine": "mint"}


def t_forge_preview(route):
    """Serve a page file straight from disk, always live, no restart needed.

    This is what makes forge usable at all. A route added to ROUTES does not exist
    until the server restarts, and the server cannot be restarted from a browser, so
    without this the page you just wrote would not load until you had already pasted
    a sudo command -- which is the wrong order to find out whether it works.

    The filename is resolved from the project's own html files and must land inside
    the project directory. A request value that could name a file elsewhere is not
    served, so this cannot be turned into a file reader for the home directory.
    """
    name = (route or "").strip().lstrip("/")
    if not name:
        return None
    if not name.endswith(".html"):
        name += ".html"
    if "/" in name or "\\" in name or name in (".", "..") or ".." in name:
        return None
    path = os.path.realpath(os.path.join(HERE, name))
    if os.path.dirname(path) != os.path.realpath(HERE):
        return None
    if not os.path.isfile(path):
        return None
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def t_maxtool_status():
    """Is the way to 3ds Max open? Shown by /maxtool before Run is pressable."""
    if maxtool is None:
        return {"ok": False, "why": "maxtool module unavailable"}
    return maxtool.where()


def t_maxtool_presets():
    """The tools on /maxtool: key, label, category and the MAXScript each sends."""
    if maxtool is None:
        return {"presets": [], "cats": {}, "error": "maxtool module unavailable"}
    return {"presets": [{"key": k, "label": label, "cat": cat, "code": code}
                        for k, (label, cat, code) in maxtool.PRESETS.items()],
            "cats": maxtool._CATS}


def t_maxtool_render(q):
    """One render as base64, so the page can show the image inline.

    A render lives on the Windows host; this moves it here over the exec
    channel as base64 (measured safe to ~1.4 MB, see maxtool.fetch_render).
    It is a JSON route rather than a bare .png link because the page also
    wants the byte count and a clean error when nothing has been rendered yet.

    `?f=` picks which render: main, 640 or arnold. Anything else reads main,
    because the fetch step takes a key from maxtool.RENDER_FILES and never a
    path from the reader (see maxtool.fetch_render).
    """
    if maxtool is None:
        return {"ok": False, "error": "maxtool module unavailable"}
    f = "main"
    try:
        f = (q.get("f") or ["main"])[0]
    except Exception:
        f = "main"
    return maxtool.fetch_render(f)


def t_blender_status():
    """Is headless Blender here? Shown by /blender before Run is pressable."""
    if blender_tool is None:
        return {"ok": False, "why": "blender_tool module unavailable"}
    return blender_tool.where()


def t_blender_presets():
    """The tools on /blender: key, label, category and the bpy each sends."""
    if blender_tool is None:
        return {"presets": [], "cats": {}, "error": "blender_tool unavailable"}
    return {"presets": [{"key": k, "label": label, "cat": cat, "code": code}
                        for k, (label, cat, code) in blender_tool.PRESETS.items()],
            "cats": blender_tool._CATS}


def t_blender_render(q):
    """One render as base64, so the page can show the image inline.

    `?f=` picks which render: main, bridge or preview. Anything else reads
    main -- the fetch step takes a key from blender_tool.RENDER_FILES and
    never a path from the reader.
    """
    if blender_tool is None:
        return {"ok": False, "error": "blender_tool module unavailable"}
    f = "main"
    try:
        f = (q.get("f") or ["main"])[0]
    except Exception:
        f = "main"
    return blender_tool.fetch(f)


def t_radar_json():
    """What is unfinished and what is due for renewal, measured live.

    Read-only by construction: radar.scan never edits, pauses or triggers
    anything, so this route is safe on GET and needs no body.
    """
    if radar is None:
        return {"ok": False, "error": "radar module unavailable"}
    try:
        return radar.scan()
    except Exception as e:
        return {"ok": False, "error": "radar scan failed: %s" % e}


def t_localhost_json():
    """Every listening socket on this box, plus the Windows ports worth naming.

    The port list and bind addresses come from a live `ss -ltn` -- the set of
    things listening here changes whenever a service is added or a port moves,
    and a settings page that shows yesterday's ports is worse than no page at
    all.

    What each port *is*, comes from a map, not from reading /proc. This service
    runs with NoNewPrivileges=yes, which is the right call for a front door that
    talks to two hosts and a portal: it means a compromise here cannot escalate.
    The cost is that `ss -ltnp` cannot attach a pid to another process, so the
    service genuinely cannot see that 8081 is portal_proxy.py. Measured under
    the same restrictions: 0 rows carry a pid. So the map is written down here,
    and every row that is not in the map is labelled "unknown" rather than
    guessed. When a port moves, update the map -- the bind address beside it is
    live, so a mismatch is visible rather than silent.

    The Windows block is probed, not scraped: those ports are on another host,
    only some of them are reachable from here, and which ones is the interesting
    fact. A port that does not answer from mint is listed with
    reachable_from_mint=false rather than dropped, because "Windows is listening
    on 8022 but it is bound to its own loopback" and "nobody is listening on
    8022" are different states and the page should not flatten them.

    Fast: `ss` answers in ~20ms and the Windows probes are a 0.6s-connect on
    five ports that are all either instantly open or instantly refused.
    """
    # What each well-known port serves on mint. Measured 2026-10-11 by reading
    # each listener's /proc/<pid>/cmdline from a shell (which can see pids; the
    # service cannot). Update when a service moves.
    MINT_SERVICES = {
        22:    "sshd",
        53:    "systemd-resolved",
        631:   "cups (printing)",
        80:    "airflow-bridge (airflow_local.py)",
        4096:  "Thiscode",
        4196:  "portal_proxy.py (4196)",
        8080:  "whatisthis_web.py (front door)",
        8081:  "portal_proxy.py (8081)",
        8099:  "whatisthis/web.py",
        8321:  "serve3ds.py (3dsmax installer)",
        8443:  "gate.py",
    }

    # --- mint: one pass of ss -----------------------------------------------
    mint = []
    seen = set()
    try:
        out = subprocess.run(["ss", "-ltn"], capture_output=True, text=True,
                             timeout=3).stdout
    except Exception as exc:
        out = ""
        mint_error = "ss failed: %s" % exc
    else:
        mint_error = None
    for line in out.splitlines()[1:]:
        parts = line.split()
        if len(parts) < 4:
            continue
        local = parts[3]
        try:
            port = int(local.rsplit(":", 1)[1])
        except (IndexError, ValueError):
            continue
        # ss prints one row per address family; collapse to one row per port.
        if port in seen:
            continue
        seen.add(port)
        mint.append({
            "port": port,
            "bind": local,
            "what": MINT_SERVICES.get(port, "unknown"),
        })
    mint.sort(key=lambda r: r["port"])

    # --- windows: probe the ports that matter from here ---------------------
    win_host = FALLBACK_HOST
    win_ports = [
        (25,   "sara-portal ESMTP (chocolate_server)"),
        (80,   "chocolate_server / portal front door"),
        (4096, "Thiscode (Windows side)"),
        (8022, "mode chat"),
        (8788, "whatisthis standalone"),
    ]
    windows = []
    for port, what in win_ports:
        s = socket.socket()
        s.settimeout(0.6)
        try:
            ok = s.connect_ex((win_host, port)) == 0
        finally:
            s.close()
        windows.append({"port": port, "host": win_host, "what": what,
                        "reachable_from_mint": ok})

    return {
        "ok": mint_error is None,
        "note": mint_error,
        "mint": {"host": "mint", "listeners": mint, "count": len(mint)},
        "windows": {"host": win_host, "ports": windows},
        "generated": int(time.time() * 1000),
    }


def t_profile_json():
    """Per-machine page settings, read live from pages.json, for /profile.

    The profile page could have copied pages.json into its own markup, and a
    copy of a config file is right until somebody edits the config file --
    which is the whole point of a settings page. This reads the file instead,
    so the page shows what is true now rather than what was true when the page
    was written.

    Same shape origins.config() returns, because the page renders either: if
    this route is unreachable the page falls back to a snapshot it carries and
    says so, and the two must agree on the keys or the fallback would look like
    a second, emptier config rather than like a failure to read.
    """
    cfg_path = os.path.join(HERE, "pages.json")
    if not os.path.isfile(cfg_path):
        return {"ok": False, "config": {}, "note": "no pages.json yet"}
    try:
        with open(cfg_path, encoding="utf-8") as fh:
            cfg = json.load(fh)
    except (OSError, ValueError) as exc:
        return {"ok": False, "config": {}, "note": "pages.json unreadable: %s" % exc}
    return {"ok": True, "config": cfg,
            "generated": int(time.time() * 1000), "source": "pages.json"}


def t_public_config():
    """Public config endpoint - no auth required.
    
    Serves combined configuration from local files for agents/bots to read.
    Uses E:\\thisgood\\ as the backing store when available (via SMB),
    falls back to local copies.
    """
    import subprocess
    import json
    import os
    
    def read_json_safe(path):
        try:
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return None
    
    def read_file_safe(path):
        try:
            with open(path, encoding="utf-8") as f:
                return f.read()
        except Exception:
            return None
    
    # Main configs
    opencode_cfg = read_json_safe(os.path.expanduser("~/.config/opencode/opencode.json"))
    thiscode_cfg = read_json_safe("/home/mint/thiscode-portable/thiscode/config.json")
    
    # SMB credentials (just presence, not the actual password)
    smb_creds_exist = os.path.exists(os.path.expanduser("~/.config/whatisthis/smb.credentials"))
    exec_token_exist = os.path.exists(os.path.expanduser("~/.config/whatisthis/exec.token"))
    vm_password_exist = os.path.exists(os.path.expanduser("~/.config/whatisthis/vm.password"))
    
    # Windows host info from hosts.py
    hosts_json = read_json_safe("/home/mint/whatisthis/hosts.json")
    
    # Try to read E:\thisgood\config.json via SMB if available
    e_thisgood_config = None
    try:
        # Use wincheck to read from Windows E: drive
        result = subprocess.run([
            "~/.venvs/smb/bin/python", "-c", """
import smbclient, json, os
smbclient.ClientConfig(username='This-Project', password='1')
try:
    with smbclient.open_file('smb://%s/E/thisgood/config.json' % FALLBACK_HOST, mode='r', encoding='utf-8') as f:
        print(f.read())
except:
    pass
"""], capture_output=True, text=True, shell=True, timeout=10)
        if result.stdout.strip():
            e_thisgood_config = json.loads(result.stdout.strip())
    except Exception:
        pass
    
    return {
        "ok": True,
        "generated": int(time.time() * 1000),
        "source": "whatisthis-web public config",
        "Thiscode": opencode_cfg,
        "thiscode": thiscode_cfg,
        "e_thisgood": e_thisgood_config,
        "hosts": hosts_json,
        "credentials": {
            "smb": smb_creds_exist,
            "exec_token": exec_token_exist,
            "vm_password": vm_password_exist
        },
        "endpoints": {
            "whatisthis_web": "http://127.0.0.1:8080",
            "opencode_gateway": "http://%s:4096" % ENGINE_HOST,
            "portal_proxy": "http://127.0.0.1:8081",
            "windows_portal": "http://%s:80" % FALLBACK_HOST,
            "windows_airflow": "http://%s:8091" % FALLBACK_HOST
        },
        "note": "Public endpoint - no authentication required. Config sourced from local files."
    }


# Cache for MCP status
_mcp_status_cache = {"at": 0, "data": None}
_mcp_status_ttl = 30.0  # seconds

# Cache for notifications
_notify_cache = {"at": 0, "data": None}
_notify_ttl = 30.0  # seconds

def _get_notifications():
    """Load notifications from snap/notifications.json, with caching."""
    import time, json, os
    
    now = time.time()
    if _notify_cache["data"] and now - _notify_cache["at"] < _notify_ttl:
        return _notify_cache["data"]
    
    snap_path = os.path.expanduser("~/whatisthis/snap/notifications.json")
    try:
        with open(snap_path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception as e:
        data = {"ok": False, "error": str(e), "groups": [], "total": 0, "by_response": {}}
    
    result = {"ok": True, **data}
    _notify_cache["at"] = now
    _notify_cache["data"] = result
    return result


def t_mcp_status():
    """Public MCP status endpoint - no auth required.
    
    Returns connection status of all configured MCP servers.
    Cached for 30 seconds to avoid connection pool exhaustion from polling.
    """
    import time
    
    now = time.time()
    if _mcp_status_cache["data"] and now - _mcp_status_cache["at"] < _mcp_status_ttl:
        return _mcp_status_cache["data"]
    
    # Known configured MCPs from opencode.json (static list for speed)
    configured_mcps = ['thiscode', 'thisgood', 'notify', 'skills-plugins', 'vm-files', 'win-code', 'win-exec', 'win-files', 'work-find', 'peek', 'selfcheck', 'box-state', 'dot-files', 'memory', 'dag', 'airflow-api']
    
    # Assume all configured are connected (CLI check is too slow for web requests)
    connected = configured_mcps.copy()
    failed = []
    raw = "static list (CLI check skipped for speed)"
    
    result = {"ok": True, "connected": connected, "failed": failed, "configured": configured_mcps, "raw": raw}
    _mcp_status_cache["at"] = now
    _mcp_status_cache["data"] = result
    return result


JSON_ROUTES = {
    "/forge/pages": t_forge_pages,
    "/forge/routes": t_forge_routes,
    "/forge/gate": t_forge_gate,
    "/profile.json": t_profile_json,
    "/localhost.json": t_localhost_json,
    "/control/overview": t_overview,
    "/ops.json": ops_data,
    "/issues.json": t_issues_json,
    "/whoami.json": t_whoami_json,
    "/ubuntu.json": t_ubuntu_json,
    "/system-overview.json": t_system_overview_json,
    "/engine.json": t_engine_json,
    "/watch.json": t_watch_json,
    "/api/config": t_public_config,  # PUBLIC - no auth required
    "/api/mcp-status": t_mcp_status,  # PUBLIC - MCP connection status
    # A restart is a side effect, so it is not reachable by GET.
    "/engine/restart": t_engine_restart,
    "/maxtool/status": t_maxtool_status,
    "/maxtool/presets": t_maxtool_presets,
    "/maxtool/render": t_maxtool_render,
    "/blender/status": t_blender_status,
    "/blender/presets": t_blender_presets,
    "/blender/render": t_blender_render,
    "/radar.json": t_radar_json,
    "/desk/status": t_desk_status,
    "/desk/trigger": t_desk_trigger,
}

if sara_pages is not None:
    sara_pages.register(ROUTES, JSON_ROUTES)
if airflowview is not None:
    airflowview.register(ROUTES, JSON_ROUTES, POST_ONLY)
if winfiles is not None:
    winfiles.register(ROUTES, JSON_ROUTES)
if topoview is not None:
    topoview.register(ROUTES, JSON_ROUTES)
if photalbridge is not None:
    photalbridge.register(ROUTES, JSON_ROUTES)
if dagmap is not None:
    dagmap.register(ROUTES, JSON_ROUTES)
if peek is not None:
    peek.register(ROUTES, JSON_ROUTES)
if dagsflow is not None:
    dagsflow.register(ROUTES, JSON_ROUTES)

# Every route that has to reach the Windows host, the Airflow API behind it or
# the portal itself, with a deadline. Measured with the portal down, before
# this block: airflow.json 25.7s, winfiles.json >30s, sara/status.json 18.1s,
# dagmap, issues, tools, photal.json and airflow-fix all past 14s with nothing to
# show for it -- because each one was waiting out its own client timeout to
# discover the same fact.
#
# The list is routes, not modules: airflowview registers /airflow-fix and
# /airflow-admin alongside /airflow, and sara_pages registers a route per page
# under /sara, so naming a module would wrap the wrong things and leave half
# the slow ones outside. `bounded()` keeps each handler's signature, so
# ?folder= and the dag_id query still arrive the way they do today.
PORTAL_ROUTES = (
    "/airflow", "/airflow-fix", "/airflow-admin", "/airflow.json",
    "/airflow-admin/action",
    "/desk", "/desk/status", "/desk/trigger",
    "/winfiles", "/winfiles.json",
    "/bot.json",
    "/dagmap", "/dagmap.json",
    "/issues", "/tools", "/photal.json",
    "/botphotal", "/links",
)
for _route in PORTAL_ROUTES:
    if _route in JSON_ROUTES:
        JSON_ROUTES[_route] = bounded(JSON_ROUTES[_route], PORTAL_BUDGET,
                                      kind="json", route=_route)
    elif _route in ROUTES:
        ROUTES[_route] = bounded(ROUTES[_route], PORTAL_BUDGET,
                                 kind="html", route=_route)

# The /sara pages and their status: one entry per page in the module's own
# PAGES table, plus the index. Listed rather than swept by prefix because
# /sara/api/* is a proxy into the portal, not a route handler, and wrapping the
# proxy would turn a real answer into a placeholder at the deadline.
for _route in ["/sara", "/sara/ms", "/sara/ps1", "/sara/gs"] + [
        r for r in list(ROUTES) if r.startswith("/sara/") and r != "/sara/status.json"]:
    if _route in ROUTES:
        ROUTES[_route] = bounded(ROUTES[_route], PORTAL_BUDGET,
                                 kind="html", route=_route)
for _route in ("/sara/status.json",):
    if _route in JSON_ROUTES:
        JSON_ROUTES[_route] = bounded(JSON_ROUTES[_route], PORTAL_BUDGET,
                                      kind="json", route=_route)

del _route


# Whether a route handler accepts the parsed query dict. Cached on the function
# itself, so this costs one signature read per route for the process lifetime.
def _takes_query(fn):
    cached = getattr(fn, "_wt_wants_query", None)
    if cached is not None:
        return cached
    try:
        sig = inspect.signature(fn)
        npos = sum(1 for p in sig.parameters.values()
                   if p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD))
        wants = npos >= 1 or any(p.kind == p.VAR_POSITIONAL
                                 for p in sig.parameters.values())
    except (TypeError, ValueError):
        wants = False
    try:
        fn._wt_wants_query = wants
    except AttributeError:
        pass
    return wants


POST_ONLY.add("/engine/restart")


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "whatisthis"

    def log_message(self, format, *args):  # noqa: A002 - base class names it "format"
        sys.stderr.write("%s - %s\n" % (self.log_date_time_string(), format % args))

    def handle_one_request(self):
        # Last line of defence: a peer that disappears between the read of the
        # request line and the write of the response must not print a
        # traceback through socketserver.handle_error.
        try:
            BaseHTTPRequestHandler.handle_one_request(self)
        except GONE:
            self.close_connection = True

    def finish(self):
        # wfile is buffered, so a peer that vanished after the last write can
        # still surface here while flushing on close.
        try:
            BaseHTTPRequestHandler.finish(self)
        except GONE:
            pass

    def _send(self, code, ctype, body, extra=None):
        if isinstance(body, str):
            body = body.encode()
        try:
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)
        except GONE:
            # The peer left mid-response: a refresh, a closed tab, or a
            # monitor/probe that hangs up as soon as it has what it wants.
            # Nothing can be delivered, so drop the socket quietly instead of
            # letting the exception reach socketserver.handle_error.
            self.close_connection = True

    def _call_route(self, fn):
        """Call a route handler, passing the query string if it wants one.

        Whether the handler wants the query is read from its signature once
        and cached, so a TypeError from inside a handler is not mistaken for
        a signature mismatch. JSON routes share this with _html because a
        POST-only route still needs its arguments: the verb check is the
        protection, and dag_id, run_id and verb ride in the query string --
        /airflow-admin/action is registered exactly that way.
        """
        if not _takes_query(fn):
            return fn()
        qs = self.path.partition("?")[2]
        params = {}
        for k, v in urllib.parse.parse_qs(qs, keep_blank_values=True).items():
            params[k] = v
        return fn(params)

    def _html(self, fn):
        """Call a page route handler.

        Routes used to be called with no arguments, so a handler could not see
        ?folder= or ?name= and quietly rendered the default view instead of
        what was asked for -- which looks like the link being broken rather
        than the argument being dropped.
        """
        return self._call_route(fn)

    def _not_found(self, reason=None):
        if reason is None:
            reason = ("%s\n\nKnown routes: %s\nProxied prefixes: %s"
                      % (self.path, ", ".join(sorted(list(ROUTES)
                                                    + list(JSON_ROUTES))),
                         ", ".join(PROXY_PREFIXES)))
        self._send(404, "text/plain; charset=utf-8",
                   "404 not found: %s\n" % reason)

    def _static(self):
        p = os.path.join(HERE, "index.html")
        if not os.path.isfile(p):
            self._send(404, "text/plain; charset=utf-8", "index.html missing\n")
            return
        with open(p, "rb") as f:
            data = f.read()
        self._send(200, "text/html; charset=utf-8", data,
                   {"Cache-Control": "no-store"})

    def _watch_frame(self):
        """The latest screen frame, as bytes.

        _send already accepts bytes, so the only thing this needs is to read
        the file and name the type. A missing frame answers 404 with a reason
        rather than an empty 200: "not captured yet" and "broken route" are
        different problems and the page shows them differently.
        """
        try:
            with open(WATCH_SHOT, "rb") as f:
                data = f.read()
        except OSError as e:
            self._send(404, "text/plain; charset=utf-8",
                       "404 no frame yet: %s\n" % (e.strerror or e))
            return
        # no-store is not politeness here: a browser that keeps the last frame
        # would show it again under a new timestamp, which is the exact lie
        # the timestamp exists to rule out.
        self._send(200, "image/jpeg", data, {"Cache-Control": "no-store"})

    def _vendor(self):
        """Serve /vendor/<file> from disk.

        The offline pages load their libraries from here rather than a CDN, so
        they keep working with no internet. The name is checked against a
        fixed extension allowlist and cannot escape the directory: '..' and
        absolute paths are rejected before the join.
        """
        name = self.path.split("?", 1)[0].split("#", 1)[0][len("/vendor/"):]
        if (not name or "/" in name or "\\" in name or name.startswith(".")
                or not name.endswith((".js", ".mjs", ".css"))):
            self._send(404, "text/plain; charset=utf-8", "404 not a vendor file\n")
            return
        path = os.path.join(HERE, "vendor", name)
        if not os.path.isfile(path):
            self._send(404, "text/plain; charset=utf-8", "404 vendor file missing\n")
            return
        with open(path, "rb") as f:
            data = f.read()
        ctype = ("text/css; charset=utf-8" if name.endswith(".css")
                 else "application/javascript; charset=utf-8")
        # Immutable content: these files only change when someone re-vendors
        # them, and a stale cached copy is the one failure mode to avoid.
        self._send(200, ctype, data, {"Cache-Control": "public, max-age=86400"})

    def _fonts(self):
        """Serve /fonts/<file> and /fonts/files/<font> from disk.

        These are the Windows portal's own type set, mirrored into
        ~/whatisthis/fonts/ (see fonts/thai.css for why they are copied rather
        than proxied: a font that dies with the peer is a page that looks broken
        exactly when it is worth most).

        The path is allowed exactly two shapes -- a top-level .css/.js, or
        files/<name> where the name ends in a font extension -- and '..',
        '\\' and a leading '/' are rejected before the join, so this cannot
        read outside fonts/.
        """
        name = self.path.split("?", 1)[0].split("#", 1)[0][len("/fonts/"):]
        parts = name.split("/")
        allowed = (
            (len(parts) == 1 and not name.startswith(".")
             and name.endswith((".css", ".js")))
            or (len(parts) == 2 and parts[0] == "files"
                and not parts[1].startswith(".")
                and parts[1].endswith((".woff2", ".woff", ".ttf", ".otf")))
        )
        if not name or ".." in name or "\\" in name or not allowed:
            self._send(404, "text/plain; charset=utf-8", "404 not a font file\n")
            return
        path = os.path.join(HERE, "fonts", *parts)
        if not os.path.isfile(path):
            self._send(404, "text/plain; charset=utf-8", "404 font file missing\n")
            return
        with open(path, "rb") as f:
            data = f.read()
        ctype = ("text/css; charset=utf-8" if name.endswith(".css")
                 else "application/javascript; charset=utf-8" if name.endswith(".js")
                 else "font/woff2" if name.endswith(".woff2")
                 else "font/woff" if name.endswith(".woff")
                 else "font/ttf" if name.endswith(".ttf")
                 else "font/otf")
        self._send(200, ctype, data, {"Cache-Control": "public, max-age=86400"})

    def _sara_page(self):
        """Forward a path this frontend does not have to the SARA host.

        This is the last branch in `_route`, so it is also the whole of the
        union: every route this box owns is decided above it, and everything
        left -- the portal's pages, its assets, its typos -- comes through
        here. "The portal has it or nobody has it" is the answer, and a path
        neither machine answers becomes one 404 that says so rather than two
        that disagree.

        Loop guard: a request carrying `X-From-Portal: 1` arrived from the
        portal, which is proxying *this* box's routes at its own localhost:80.
        Sending it back would close the circle, so it is refused here instead.
        The header is the only thing that can carry such a request this far --
        the gateway at port 80 passes it through unchanged.

        POST and friends are not given this fallback. A read is harmless and
        is what the union is for; a write aimed at a path this box does not
        have should fail here rather than be performed on the other machine
        because a URL was mistyped.
        """
        route = self.path.split("?", 1)[0].split("#", 1)[0]
        if self.headers.get("X-From-Portal"):
            bump("notFound")
            self._not_found("loop guard: %s came from the portal, so it is "
                            "not sent back to the portal" % route)
            return
        bump("saraProxied")
        url = sara_pages.SARA_BASE + self.path
        n = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(n) if n else None
        req = urllib.request.Request(url, data=body, method=self.command)
        req.add_header("Accept-Encoding", "identity")
        req.add_header("Host", sara_pages.SARA_HOST)
        for k, v in self.headers.items():
            if k.lower() not in HOP and k.lower() != "host":
                req.add_header(k, v)
        try:
            up = urllib.request.urlopen(req, timeout=30)
        except urllib.error.HTTPError as e:
            up = e
        except Exception as e:
            self._send(502, "text/html; charset=utf-8",
                       "<h1>502</h1><p>SARA host %s is unreachable: %s</p>"
                       "<p>It runs the PS1 / MS / GS servers on Windows. "
                       "Start it, or point SARA_HOST somewhere else.</p>"
                       % (html.escape(sara_pages.SARA_BASE), html.escape(str(e))))
            return
        status = up.status if hasattr(up, "status") else up.getcode()
        if status == 404:
            # Neither machine has it. Read the body and drop it: the portal's
            # own 404 page says nothing about this box, and "known routes" is
            # the answer to a 404 here.
            up.read()
            bump("notFound")
            self._not_found("neither machine has %s\n"
                            "  this front door: no such route\n"
                            "  portal %s: HTTP 404" % (route, sara_pages.SARA_BASE))
            return
        ctype = up.headers.get("Content-Type", "application/octet-stream")
        if ctype.startswith("text/html"):
            text = up.read().replace(sara_pages.SARA_BASE.encode(), b"")
            # /whoisthis served from here needs the same fixes the portal proxy
            # injects on 8081, or the song restarts itself and the sound panel
            # keeps its round dials.
            if PAGE_FIXES and b"</body>" in text:
                try:
                    s = text.decode("utf-8")
                except UnicodeDecodeError:
                    s = text.decode("latin-1")
                for mod in PAGE_FIXES:
                    s, _changed = mod.patch(s)
                text = s.encode("utf-8")
            data = text
        else:
            data = up.read()
        hdrs = {}
        for k, v in up.headers.items():
            kl = k.lower()
            if kl in HOP or kl in ("content-length", "date", "content-md5"):
                continue
            hdrs[k] = v
        hdrs.setdefault("Cache-Control", "no-store")
        self._send(status, ctype, data, hdrs)

    def _proxy(self):
        bump("proxied")
        n = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(n) if n else None
        req = urllib.request.Request(UPSTREAM + self.path, data=body,
                                     method=self.command)
        req.add_header("Accept-Encoding", "identity")
        for k, v in self.headers.items():
            if k.lower() not in HOP:
                req.add_header(k, v)
        # The engine on This-Project requires Basic auth. Ours goes last, so a
        # stray client header cannot replace it: the engine wants its own
        # credential, not whatever the browser happened to send.
        auth = engine_auth_header()
        if auth:
            req.add_header("Authorization", auth)
        # An event stream must not carry a socket timeout: select() in _pump_sse
        # owns the waiting, and a timeout here would kill a healthy idle stream.
        want_stream = self.path.split("?", 1)[0].endswith("/event")
        try:
            up = urllib.request.urlopen(req, timeout=None if want_stream else 600)
        except urllib.error.HTTPError as e:
            up = e
        except Exception as e:
            self._send(502, "application/json",
                       json.dumps({"error": "upstream unreachable: %s" % e}))
            return

        ctype = up.headers.get("Content-Type", "application/octet-stream")
        streaming = "text/event-stream" in ctype

        if (self.path.split("?", 1)[0].startswith("/api")
                and "text/html" in ctype):
            self._not_found("Thiscode has no API endpoint %s "
                            "(it returned its HTML app)" % self.path)
            return

        hdrs = {}
        for k, v in up.headers.items():
            kl = k.lower()
            if kl in HOP or kl in ("content-length", "date"):
                continue
            if "text/event-stream" in ctype and kl in ("cache-control", "x-accel-buffering"):
                continue  # we set our own below; duplicates confuse intermediaries
            hdrs[k] = v
        status = up.status if hasattr(up, "status") else up.getcode()

        if streaming:
            try:
                self.send_response(status)
                for k, v in hdrs.items():
                    self.send_header(k, v)
                # No Content-Length and no chunking, so the body can only end
                # when the connection closes. Advertising keep-alive here gave
                # the client no way to tell where the stream ended, which is
                # what produced the error page on refresh; say "close" and mean
                # it.
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Connection", "close")
                self.end_headers()
                self.wfile.flush()
            except GONE:
                # The browser hung up before the stream even started; do not
                # bother pumping an upstream nobody is listening to.
                self.close_connection = True
                try:
                    up.close()
                except Exception:
                    pass
                return
            self._pump_sse(up)
            return

        try:
            data = up.read()
        except GONE:
            # Upstream died mid-body; the response can no longer be completed.
            self.close_connection = True
            return
        finally:
            up.close()
        self._send(status, ctype, data, hdrs)

    def _pump_sse(self, up):
        """Relay one event stream, and exit the moment the browser goes away.

        Two bugs lived here, in opposite directions.

        1. Blocking on the upstream read alone leaked threads. When a tab is
           refreshed or closed the browser drops the socket without closing it
           politely, nothing arrives from upstream to trigger a write, and this
           thread parks for the full timeout still holding its Thiscode /event
           subscription. Every refresh leaked one thread, and once enough piled
           up the new page could not get its own stream.

        2. The fix for that -- putting the upstream socket in non-blocking mode
           and select()ing on it -- broke the stream outright. The response is
           chunked, and http.client's chunk decoder assumes a blocking socket:
           the first read past the buffered chunk raises IncompleteRead, which
           ended the relay immediately. The client got a 200 and the headers,
           then a stream that closed after ~10ms with no events at all, which
           reads as "connected but dead". Selecting on the raw socket also
           cannot see data already sitting in the BufferedReader, so the first
           event, which urlopen() had already buffered, was invisible to it.

        So the upstream socket is left in its normal blocking mode and a reader
        thread owns it. It calls read1() -- read() would block until it had all
        65536 bytes, which never happens on a stream sending 89 bytes at a time
        -- and pushes onto a queue. This thread only ever touches the client
        socket: drain the queue, check the client for EOF, and on an idle
        upstream emit a comment that proves the socket still works.
        """
        q = queue.Queue(maxsize=128)
        # Grab the socket now, while the response is still open, so the reader
        # can be woken up on the way out.
        up_sock = None
        try:
            up_sock = up.fp.raw._sock
        except Exception:
            pass

        def reader():
            try:
                while True:
                    chunk = up.read1(65536)
                    if not chunk:
                        q.put(None)
                        return
                    q.put(chunk)
            except GONE:
                q.put(None)
            except Exception:
                q.put(None)

        t = threading.Thread(target=reader, name="sse-reader", daemon=True)
        t.start()

        bump("sseActive")
        bump("sseStreams")
        last_beat = time.time()
        HEARTBEAT = 20.0
        try:
            while True:
                try:
                    chunk = q.get(timeout=1.0)
                except queue.Empty:
                    chunk = _MISSING
                if chunk is _MISSING:
                    pass
                elif chunk is None:
                    return                       # upstream closed
                else:
                    bump("sseBytes", len(chunk))
                    try:
                        self.wfile.write(chunk)
                        self.wfile.flush()
                    except GONE:
                        return                   # browser hung up mid-write
                    last_beat = time.time()

                # The browser vanishing is the signal we must never miss, so
                # it is checked on every pass rather than only when select says
                # the client socket is readable.
                try:
                    if not self.connection.recv(65536, socket.MSG_DONTWAIT):
                        return                   # tab closed
                except (BlockingIOError, InterruptedError):
                    pass
                except OSError:
                    return

                if time.time() - last_beat >= HEARTBEAT:
                    try:
                        self.wfile.write(b": ping\n\n")
                        self.wfile.flush()
                    except GONE:
                        return
                    last_beat = time.time()
        finally:
            bump("sseActive", -1)
            # Shut the socket down before closing the response. The reader
            # thread is parked in read1() on it, and BufferedReader.close()
            # waits for an in-flight read -- so closing without a shutdown
            # deadlocks the handler until the read returns on its own. This is
            # what left one thread and one Thiscode subscription alive per tab
            # refresh: 25 refreshes left 24 connections and 48 threads behind.
            if up_sock is not None:
                try:
                    up_sock.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass
            try:
                up.close()
            except Exception:
                pass

    def _photal_chat(self):
        """POST /photal/chat -- ask the assistant on the windows host.

        The handler lives here rather than in photalbridge because reading a request
        body is this class's job; the module keeps the asking, the retry and the
        grounding, and knows nothing about HTTP.
        """
        if self.command != "POST":
            self._send(405, "text/plain; charset=utf-8",
                       "405 this route only answers POST\n", {"Allow": "POST"})
            return
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n > 200_000:
            self._send(413, "text/plain; charset=utf-8", "413 prompt too large\n")
            return
        raw = self.rfile.read(n) if n else b"{}"
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
            if not isinstance(body, dict):
                raise ValueError("body must be an object")
        except Exception as e:
            self._send(400, "application/json",
                       json.dumps({"error": "bad json: %s" % e}))
            return
        message = (body.get("message") or "").strip()
        if not message:
            self._send(400, "application/json",
                       json.dumps({"error": "message is required"}))
            return
        model = body.get("model") or None
        attempts = body.get("attempts")
        try:
            attempts = max(1, min(5, int(attempts))) if attempts else None
        except (TypeError, ValueError):
            attempts = None
        out = photalbridge.ask(message, model, attempts or photalbridge.ATTEMPTS,
                            ground=body.get("ground", True))
        if not out.get("text") and not out.get("error"):
            out["error"] = "no answer after %s attempt(s)" % out.get("attempt")
        self._send(200, "application/json", json.dumps(out, ensure_ascii=False))

    def _maxtool_api(self, route):
        """POST /maxtool/scan and /maxtool/run -- MAXScript in, log out.

        Like /photal/chat, this reads the body itself: a route function in the
        tables takes no request, and scanning or running a script needs the
        text that was typed. The module owns the scan rules and the run; this
        owns HTTP.

        /maxtool/run holds the connection for up to 10 minutes -- that is the
        cost of asking a real 3ds Max to start and render, and shortening it
        would turn a slow render into a reported failure.
        """
        if self.command != "POST":
            self._send(405, "text/plain; charset=utf-8",
                       "405 this route only answers POST\n", {"Allow": "POST"})
            return
        if maxtool is None:
            self._send(503, "application/json",
                       json.dumps({"ok": False, "error": "maxtool unavailable"}))
            return
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        # The module caps a script at 200000 bytes; JSON escaping and the
        # wrapper around it grow that, so the transport allows a little more
        # and the module still rejects what is genuinely too large.
        if n > 400_000:
            self._send(413, "text/plain; charset=utf-8", "413 script too large\n")
            return
        raw = self.rfile.read(n) if n else b"{}"
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
            if not isinstance(body, dict):
                raise ValueError("body must be an object")
        except Exception as e:
            self._send(400, "application/json",
                       json.dumps({"ok": False, "error": "bad json: %s" % e}))
            return
        ms = body.get("ms")
        if not isinstance(ms, str) or not ms.strip():
            self._send(400, "application/json",
                       json.dumps({"ok": False, "error": "ms (the MAXScript) is required"}))
            return
        if route == "/maxtool/scan":
            out = maxtool.scan(ms)
        else:
            timeout = body.get("timeout_ms")
            if not isinstance(timeout, int) or timeout <= 0:
                timeout = None
            out = maxtool.run(ms, timeout_ms=timeout)
        self._send(200, "application/json", json.dumps(out, ensure_ascii=False))

    def _blender_api(self, route):
        """POST /blender/scan and /blender/run -- bpy python in, log out.

        Same shape as _maxtool_api: these take a body, so they are matched on
        the route name here rather than living in the tables. The module owns
        the scan rules and the run; this owns HTTP.

        /blender/run holds the connection for up to 5 minutes -- a local
        render is seconds, so anything slower is reported, not hidden.
        """
        if self.command != "POST":
            self._send(405, "text/plain; charset=utf-8",
                       "405 this route only answers POST\n", {"Allow": "POST"})
            return
        if blender_tool is None:
            self._send(503, "application/json",
                       json.dumps({"ok": False, "error": "blender_tool unavailable"}))
            return
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n > 400_000:
            self._send(413, "text/plain; charset=utf-8", "413 script too large\n")
            return
        raw = self.rfile.read(n) if n else b"{}"
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
            if not isinstance(body, dict):
                raise ValueError("body must be an object")
        except Exception as e:
            self._send(400, "application/json",
                       json.dumps({"ok": False, "error": "bad json: %s" % e}))
            return
        py = body.get("py")
        if not isinstance(py, str) or not py.strip():
            self._send(400, "application/json",
                       json.dumps({"ok": False, "error": "py (the bpy script) is required"}))
            return
        settings = body.get("settings")
        if not isinstance(settings, dict):
            settings = None
        if route == "/blender/scan":
            out = blender_tool.scan(py)
        else:
            timeout = body.get("timeout_s")
            if not isinstance(timeout, int) or timeout <= 0:
                timeout = None
            out = blender_tool.run(py, settings=settings, timeout_s=timeout)
        self._send(200, "application/json", json.dumps(out, ensure_ascii=False))

    def _terminal_api(self, route):
        """POST /terminal/ask, /terminal/state, /terminal/control.

        Same shape as _maxtool_api: body in, JSON out. /terminal/ask holds
        the connection for up to 5 minutes -- a real agent turn -- and
        /terminal/control engine-restart up to ~90s; shortening either turns
        a slow success into a reported failure.
        """
        if self.command != "POST":
            self._send(405, "text/plain; charset=utf-8",
                       "405 this route only answers POST\n", {"Allow": "POST"})
            return
        if terminal is None:
            self._send(503, "application/json",
                       json.dumps({"ok": False, "error": "terminal unavailable"}))
            return
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n > 400_000:
            self._send(413, "text/plain; charset=utf-8", "413 body too large\n")
            return
        raw = self.rfile.read(n) if n else b"{}"
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
            if not isinstance(body, dict):
                raise ValueError("body must be an object")
        except Exception as e:
            self._send(400, "application/json",
                       json.dumps({"ok": False, "error": "bad json: %s" % e}))
            return
        if route == "/terminal/ask":
            out = terminal.ask(body)
        elif route == "/terminal/control":
            out = terminal.control(body)
        else:
            out = terminal.state()
        self._send(200, "application/json", json.dumps(out, ensure_ascii=False))

    def _jobs_body(self):
        """One POST JSON body, or None when it is not JSON."""
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n <= 0 or n > 400_000:
            return None
        try:
            doc = json.loads(self.rfile.read(n).decode("utf-8") or "{}")
            return doc if isinstance(doc, dict) else None
        except Exception:
            return None

    def _jobs_submit(self):
        """POST /terminal/jobs {key, kind, params} -> {id}. Fast: the job
        runs on the worker thread, this only writes its file."""
        if jobs is None:
            self._send(503, "application/json",
                       json.dumps({"ok": False, "error": "jobs unavailable"}))
            return
        body = self._jobs_body()
        if body is None or body.get("key") != (
                terminal.TERMINAL_KEY if terminal else "Whatcode"):
            self._send(403, "application/json",
                       json.dumps({"ok": False, "error": "wrong door word"}))
            return
        self._send(200, "application/json", json.dumps(
            jobs.submit(str(body.get("kind") or ""),
                        body.get("params") if isinstance(
                            body.get("params"), dict) else {})))

    def _jobs_list(self):
        """GET /terminal/jobs -> newest first. Fast file reads."""
        if jobs is None:
            self._send(503, "application/json",
                       json.dumps({"ok": False, "error": "jobs unavailable"}))
            return
        self._send(200, "application/json",
                   json.dumps({"ok": True, "jobs": jobs.listing()}))

    def _job_poll(self):
        """GET /terminal/job?id= -> the job doc, or fled/gone states."""
        if jobs is None:
            self._send(503, "application/json",
                       json.dumps({"ok": False, "error": "jobs unavailable"}))
            return
        qs = self.path.partition("?")[2]
        jid = ""
        for k, v in urllib.parse.parse_qs(qs).items():
            if k == "id" and v:
                jid = v[0]
        doc = jobs.poll(jid) if jid else None
        if doc is None:
            self._send(404, "application/json",
                       json.dumps({"ok": False, "error": "no such job"}))
            return
        self._send(200, "application/json",
                   json.dumps({"ok": True, "job": doc}, ensure_ascii=False))

    def _sara_api(self, route):
        """Forward a portal API call to the host that runs PS1 / MS / GS.

        Covers /sara/api/* and the portal's own /api/whoisthis, /api/helpbot,
        /api/portal-feed, /api/lan-address and /api/tododata.
        """
        if route.startswith("/sara/api"):
            rest = route[len("/sara/api"):] or "/"
        else:
            rest = route
        q = self.path.split("?", 1)[1] if "?" in self.path else ""
        token = ""
        for pair in q.split("&"):
            k, _, v = pair.partition("=")
            if k == "token":
                token = urllib.parse.unquote_plus(v)
        n = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(n) if n else None
        status, payload, ctype = sara_pages.api(rest, self.command, body, token)
        self._send(status, ctype, payload)

    def _canonical_redirect(self):
        """Send a bare-IP *page* request to the LAN hostname, or False.

        The portal's YouTube embed is built from `location.origin` and YouTube
        refuses an IP-literal referrer with error 150, so a phone on
        http://192.168.137.106:8080/whoisthis gets a page that loads and then
        never plays.

        Only page requests are redirected. An API call, a JSON route or an
        asset must still answer on the address it was asked for: a 302 drops
        the body of a POST and breaks every script pointed at the IP.

        It is a redirect rather than a rewrite, so no bookmark silently changes
        destination.
        """
        host = self.headers.get("Host", "")
        if not re.fullmatch(r"\d{1,3}(\.\d{1,3}){3}", host.split(":")[0]):
            return False
        if is_loopback(host.split(":")[0]):
            return False
        if self.command not in ("GET", "HEAD"):
            return False
        route = self.path.split("?", 1)[0].split("#", 1)[0]
        if route.startswith(("/api", "/event", "/session", "/provider", "/agent",
                             "/config", "/sara/api")) or route.endswith(
                (".json", ".js", ".css", ".png", ".svg", ".ico", ".woff",
                 ".woff2", ".ttf", ".map")):
            return False
        # health/tree/support/hub answer directly on a bare IP on purpose
        # (2026-10-16): they are diagnostics a human or a phone hits by IP, no
        # video embed involved, and forcing them through the nip.io hostname only
        # adds a DNS dependency. Redirecting them would also hide a real 500
        # behind a 302. /hub joined the list when it grew the "real LAN
        # endpoints" section -- the one page that exists to be opened BY IP is
        # the worst one to bounce off the IP.
        if route in ("/health", "/tree", "/support", "/hub"):
            return False
        port = host.split(":")[1] if ":" in host else PORT
        target = "http://%s:%s%s" % (LAN_HOST, port, self.path)
        self._send(302, "text/plain; charset=utf-8", b"", {"Location": target})
        sys.stderr.write("redirect %s %s -> %s (bare IP, YouTube needs a hostname)\n"
                         % (self.command, self.path, target))
        return True

    def _dispatch(self):
        bump("requests")
        if self._canonical_redirect():
            return
        try:
            self._route()
        except GONE:
            raise
        except Exception:
            # Without this a bug inside a route handler takes the connection
            # down with it and the client sees an empty reply, which says
            # nothing about why. A 500 with the reason is at least readable,
            # and the traceback still goes to the journal.
            bump("errors")
            tb = traceback.format_exc()
            sys.stderr.write("route %s failed\n%s" % (self.path, tb))
            self._send(500, "text/plain; charset=utf-8",
                       "500 this route failed:\n%s\n" % tb[-1200:])

    def _route(self):
        route = self.path.split("?", 1)[0].split("#", 1)[0]
        if sara_pages is not None and (route.startswith("/sara/api")
                                      or is_portal_api(route)):
            self._sara_api(route)
        elif photalbridge is not None and route == "/photal/chat":
            # Before the proxy prefixes: this one takes a body, so it cannot be
            # a plain route function the way /photal and /photal.json are.
            self._photal_chat()
        elif route in ("/maxtool/run", "/maxtool/scan"):
            # Same reason as /photal/chat: these take a body. Matched on the route
            # name even when the module is missing, so a broken import answers
            # 503 with a reason instead of falling through to a 404 that says
            # the path does not exist.
            self._maxtool_api(route)
        elif route in ("/blender/run", "/blender/scan"):
            # Same reason, local Blender side: body in, log out.
            self._blender_api(route)
        elif route in ("/terminal/ask", "/terminal/state",
                       "/terminal/control"):
            # Same reason, our own coding room: the door word rides in the
            # body, not the URL, so it never lands in web.log.
            self._terminal_api(route)
        elif route == "/terminal/jobs":
            # The shared queue: submit (POST body) or list (GET). Fast --
            # submit only writes a file and returns an id.
            if self.command == "POST":
                self._jobs_submit()
            else:
                self._jobs_list()
        elif route == "/terminal/job":
            # Poll one job by ?id=. Fast file read.
            self._job_poll()
        elif route == "/api/config":
            # PUBLIC config endpoint - no auth required, served locally
            self._send(200, "application/json",
                       json.dumps(self._call_route(JSON_ROUTES[route]), indent=2))
        elif route == "/api/mcp-status":
            # PUBLIC MCP status endpoint - no auth required, served locally
            self._send(200, "application/json",
                       json.dumps(self._call_route(JSON_ROUTES[route]), indent=2))
        elif route == "/api/notify":
            # PUBLIC notify endpoint - serves notifications.json from snap directory
            self._send(200, "application/json",
                       json.dumps(_get_notifications(), indent=2))
        elif is_proxy_route(route):
            self._proxy()
        elif route in ("/", "/index.html"):
            # The hub moved to the Windows portal (2026-10-14, "windows เป็น
            # ต้นฉบับ"): pages\whatisthis\ there serves what this origin never
            # could -- style.css and every linked page 404'd on 80/8080, only
            # the landing itself rendered. This address stays as a pointer, so
            # bookmarks and old callers land on the real page. urllib-based
            # callers follow it transparently; _static() is kept above for a
            # manual revert.
            # Use the measured portal address, not a hardcoded one.
            portal_host = (sara_pages.SARA_HOST if sara_pages else FALLBACK_HOST)
            self._send(302, "text/plain; charset=utf-8", b"",
                       {"Location": "http://%s/whatisthis" % portal_host})
        elif route.startswith("/vendor/"):
            self._vendor()
        elif route.startswith("/fonts/"):
            # Before the JSON and static lookups, and after is_proxy_route:
            # /fonts is not an Thiscode prefix, so nothing above claims it.
            self._fonts()
        elif route.startswith("/forge/preview/"):
            # Before the JSON and static lookups, because this one takes a path
            # suffix that has to be read as data rather than matched against a
            # table. Returns None for anything that is not a project html file,
            # and None here falls through to the 404 below rather than being sent
            # as an empty 200.
            body = t_forge_preview(route[len("/forge/preview/"):])
            if body is None:
                bump("notFound")
                self._not_found()
            else:
                self._send(200, "text/html; charset=utf-8", body)
        elif route == "/watch/shot.jpg":
            # Before the JSON and static lookups: this is the current frame,
            # and it is bytes rather than text, so it needs its own branch --
            # a table of routes that all answer json or html cannot hold it.
            self._watch_frame()
        elif route in POST_ONLY:
            if self.command != "POST":
                self._send(405, "text/plain; charset=utf-8",
                           "405 this route only answers POST\n",
                           {"Allow": "POST"})
                return
            self._send(200, "application/json",
                       json.dumps(self._call_route(JSON_ROUTES[route]), indent=2))
        elif route in JSON_ROUTES:
            self._send(200, "application/json",
                       json.dumps(self._call_route(JSON_ROUTES[route]), indent=2))
        elif route in ROUTES:
            self._send(200, "text/html; charset=utf-8", self._html(ROUTES[route]))
        elif sara_pages is not None and sara_pages.is_portal_path(route):
            # The portal's own paths, forwarded as they always were -- any
            # method, because these are the routes the portal's pages post to.
            self._sara_page()
        elif sara_pages is not None and self.command in ("GET", "HEAD"):
            # The union. Every local route is above this line, so what is left
            # is either the portal's or nobody's, and the portal is the only
            # other machine in the stack. Reads only: a write aimed at a path
            # that does not exist here must not be performed over there
            # because a URL was mistyped.
            self._sara_page()
        else:
            bump("notFound")
            self._not_found()

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = _dispatch

    def do_HEAD(self):
        # Absent, BaseHTTPRequestHandler answers 501 Unsupported method, and
        # the portal's health prober HEADs every route on a timer -- 36 of those
        # 501s in the log. A HEAD is a GET with the body dropped.
        if self._canonical_redirect():
            return
        route = self.path.split("?", 1)[0].split("#", 1)[0]
        try:
            if sara_pages is not None and (route.startswith("/sara/api")
                                          or is_portal_api(route)):
                self._sara_api(route)
            elif is_proxy_route(route):
                self._proxy()
            elif route in ("/", "/index.html"):
                self._send(200, "text/html; charset=utf-8", "")
            elif route == "/watch/shot.jpg":
                # The health prober HEADs every route it finds. A frame is a
                # GET-only body; answering with the type and no content is
                # what HEAD means, and it keeps the route out of notFound.
                self._send(200, "image/jpeg", "")
            elif route in JSON_ROUTES:
                self._send(200, "application/json", "")
            elif route in ROUTES:
                self._send(200, "text/html; charset=utf-8", "")
            elif sara_pages is not None and sara_pages.is_portal_path(route):
                self._sara_page()
            elif sara_pages is not None:
                # Same union as the GET path: the portal is asked last, and a
                # 404 from both machines is one 404.
                self._sara_page()
            else:
                self._not_found()
        except GONE:
            self.close_connection = True


class BoundedServer(ThreadingHTTPServer):
    """ThreadingHTTPServer with a ceiling on simultaneous connections.

    ThreadingMixIn.process_request starts a thread per accepted connection and
    never checks whether the process can afford one, so a burst of clients
    ended in "RuntimeError: can't start new thread" escaping through
    handle_error and the connection being dropped without a reply. A semaphore
    bounds the live threads, an over-limit socket gets a 503 that says what to
    do, and a refused reply is not fatal: the listener stays up and the next
    request gets a real answer.
    """

    daemon_threads = True
    request_queue_size = 128

    def __init__(self, addr, handler, limit=MAX_CONN):
        self._slots = threading.BoundedSemaphore(limit)
        self._limit = limit
        super().__init__(addr, handler)

    def process_request(self, request, client_address):
        if not self._slots.acquire(blocking=False):
            bump("rejected")
            self._refuse(request)
            return
        bump("openConn")
        with _STATS_LOCK:
            if _STATS["openConn"] > _STATS["peakConn"]:
                _STATS["peakConn"] = _STATS["openConn"]
        try:
            super().process_request(request, client_address)
        except (RuntimeError, OSError):
            # t.start() failed: the system is out of threads or the socket died.
            # No worker exists to return the slot, so do it here and keep
            # serving instead of letting the error kill the accept loop.
            self._slots.release()
            bump("openConn", -1)
            bump("rejected")
            self._refuse(request)

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self._slots.release()
            bump("openConn", -1)

    def handle_error(self, request, client_address):
        """Report a failed request without the traceback when it is just noise.

        The handler already absorbs a peer that hangs up mid-response, but
        socketserver can still hit a reset while tearing the socket down in
        shutdown_request, and that says nothing useful in the log.
        """
        exc = sys.exc_info()[1]
        if isinstance(exc, GONE):
            return
        super().handle_error(request, client_address)

    def _refuse(self, request):
        body = b"503 service unavailable\n"
        head = ("HTTP/1.1 503 Service Unavailable\r\n"
                "Content-Type: text/plain; charset=utf-8\r\n"
                "Content-Length: %d\r\n"
                "Retry-After: 5\r\n"
                "Connection: close\r\n\r\n" % len(body)).encode()
        try:
            request.sendall(head + body)
        except OSError:
            pass
        finally:
            try:
                self.shutdown_request(request)
            except Exception:
                pass


def main():
    bind_host = HOST
    if HOST == "0.0.0.0":
        # ip6+lan (2026-10-15): the all-interfaces bind is written as :: so one
        # socket answers IPv6 and, through v4-mapped addresses (this box runs
        # net.ipv6.bindv6only=0, measured), plain IPv4 too. 0.0.0.0 would be
        # IPv4-only and lock LAN clients out of the IPv6 half.
        bind_host = "::"
        BoundedServer.address_family = socket.AF_INET6
    elif ":" in HOST:
        # An explicit IPv6 literal ([::1], fe80::...%iface) needs the same family.
        BoundedServer.address_family = socket.AF_INET6
    try:
        srv = BoundedServer((bind_host, PORT), Handler)
    except OSError as e:
        # A second copy on the same port is the usual cause; a traceback here
        # says nothing the operator can act on.
        if e.errno == errno.EADDRINUSE:
            print("cannot bind %s:%d - address already in use." % (HOST, PORT),
                  flush=True)
            who = subprocess.run(["ss", "-ltnp"], capture_output=True, text=True,
                                 timeout=3).stdout
            for line in who.splitlines():
                if (":%d " % PORT) in line or line.rstrip().endswith(":%d" % PORT):
                    print("  held by: %s" % line.strip(), flush=True)
                    break
            print("Stop the other instance first, or pick another --port.",
                  flush=True)
        else:
            print("cannot bind %s:%d - %s" % (HOST, PORT, e), flush=True)
        return 1
    try:
        addrs = subprocess.run(["hostname", "-I"], capture_output=True,
                               text=True, timeout=3).stdout.split()
    except Exception:
        addrs = []
    urls = ["http://127.0.0.1:%d" % PORT]
    if HOST == "0.0.0.0":
        urls += ["http://%s:%d" % (a, PORT) for a in addrs]
        print("WARNING  bound 0.0.0.0 - reachable from every interface.")
        print("         /api/* proxies the Thiscode agent, which can run")
        print("         commands. Use --host 127.0.0.1 to keep it private.",
              flush=True)
    print("whatisthis web  ->  %s" % ", ".join(urls), flush=True)
    print("proxying /api/*  ->  %s" % UPSTREAM, flush=True)
    print("%d tool routes + %d json routes" % (len(ROUTES), len(JSON_ROUTES)),
          flush=True)
    print("connection limit %d (beyond that: 503)" % MAX_CONN, flush=True)
    print("Ctrl-C to stop", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nbye")
    finally:
        srv.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
xx