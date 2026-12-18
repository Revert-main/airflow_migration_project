"""The Windows portal, as this box reaches it: one host, three pages, one JSON.

Missing, and written 2026-10-08 after `whatisthis_web.py` was found importing it.
The contract was recovered from the call sites in that file, which are:

    sara_pages.SARA_BASE                       # base URL, string-concatenated
    sara_pages.SARA_HOST
    sara_pages.is_portal_path(route)           # "is this the portal's path?"
    sara_pages.register(ROUTES, JSON_ROUTES)   # add the pages to the tables

The import in whatisthis_web.py is guarded, and the module sets None on failure:
losing these routes must not cost the other 126. That is why nothing here runs
at import time and nothing here can raise into its caller.

Where the host comes from
-------------------------
The portal address is read from the central table (`hosts.get("sara_host")`,
overridable by $SARA_HOST) -- never a literal. It used to be 192.168.1.37 on
the network the portal and this box share; that NIC died 2026-10-11, the
declaration then went 192.168.1.10 -> 192.168.1.23, and as of 2026-12-16 the
declared value is 192.168.108.1 (the VMnet8 address that answers :80 from
every network; 192.168.1.23 went down when the LAN moved to 10.221.57.231).
`portal_proxy.py` resolves the same key at runtime, so when the portal
address changes, both follow.

What the routes are
-------------------
    /sara          the index of the three
    /sara/ps1      PowerShell state on that host
    /sara/ms       the mode-chat / service state
    /sara/gs       the Google Cloud pipeline state
    /sara/status   one line: reachable, and which of the three answered

All five are pages this box renders itself from data it fetches, not redirects.
The portal has no such pages: it exposes the Windows-side checks, and this is
the layer that turns them into something readable. Proxying instead would mean
the answer to "is the portal up" came from the thing being asked about.
"""
import json
import os
import urllib.parse
import sys as _sys

_sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hosts as _hosts  # noqa: E402

# The portal's canonical address. Overridable because the same portal is
# reachable on two networks and a box that moves should not need a code change.
# Environment first, then hosts.json. Both were already possible here; what was
# missing was the file, so the address existed in three places at once.
SARA_HOST = os.environ.get("SARA_HOST") or _hosts.get("sara_host")
SARA_BASE = os.environ.get("SARA_BASE", "http://%s" % SARA_HOST)

# The three checks, and the page each one gets. The key is the route, the value
# is what the page says it is reading; the page itself fetches, so this table is
# documentation that cannot drift away from the routes it names.
PAGES = {
    "ps1": ("/sara/ps1", "PowerShell state on the Windows host"),
    "ms": ("/sara/ms", "mode chat: modes, systems, recent commands"),
    "gs": ("/sara/gs", "Google Cloud pipeline state and its blocker"),
}

# Where each of the three is actually answered on the portal.
#
# The table above names the paths *this* box serves, and it used to be used for
# both ends. It cannot be: the portal does not own /sara/ps1 -- it owns /ps1,
# /ms and /gs at the top level (measured 2026-10-10 with X-From-Portal: 1, which
# suppresses its mint proxy, so a 200 there is the portal's own page: /ps1 is the
# PS1 SERVER, /ms is MS SERVER on :8022, /gs is the GS PIPELINE).
#
# Asking the portal for /sara/ms therefore found nothing it owned, but the path
# *is* in the route list mint publishes at /forge/routes, so its own proxy sent
# the request back to mint -- which answered it from ROUTES and asked again. One
# browser click measured 95 server-side requests and 192 connections against a
# pool of 96, and every other route got 503 while it ran. The loop guard lives on
# the fallback path in whatisthis_web.py, so a first-class route never reached
# it; the guard that works is not asking for a name the other machine can only
# answer by handing back.
PORTAL_PATHS = {
    "ps1": "/ps1",
    "ms": "/ms",
    "gs": "/gs",
}


def portal_path(key: str) -> str:
    """The portal's own path for one of the three, falling back to the local name."""
    return PORTAL_PATHS.get(key) or (PAGES.get(key, (key, ""))[0])

# Portal-owned paths. `is_portal_path` is what the server asks before deciding a
# request is its own business rather than a pass-through: anything else is a
# whatisthis page and must be served from here.
# Top-level pages the portal owns and this box does not render. The front door
# (w.html) links to /truth, /wlog and /work as ordinary same-origin links, and
# they were plain 404s here because a path only reaches _sara_page() when it
# matches this list. They answer 200 on the Windows host (measured directly),
# so they are forwarded rather than reimplemented -- a second copy of a page
# that is edited on the portal is a copy that goes stale.
#
# /shifts is deliberately absent: ~/whatisthis/shifts.html is local and the
# ROUTES table is consulted first, so it wins without a round trip to Windows
# and still renders when the portal is down.
_PORTAL_PREFIXES = ("/sara", "/whoisthis", "/portal", "/api/wt",
                    "/truth", "/wlog", "/work")

# Paths under /sara/api are the portal's own API and must be proxied verbatim,
# with the token attached by the caller. They are not pages this box renders.
PORTAL_API_PREFIX = "/sara/api"


def is_portal_path(route: str) -> bool:
    """True when `route` belongs to the Windows portal rather than to whatisthis.

    Exact matches count, and so does anything nested below a portal prefix.
    `/sara` is the portal's index; `/sara/ps1` is one of its pages; `/sarafoo` is
    neither, and treating it as the portal's would hand a whatisthis page to the
    portal that has never heard of it.
    """
    if not route:
        return False
    path = route.split("?", 1)[0].split("#", 1)[0]
    for prefix in _PORTAL_PREFIXES:
        if path == prefix or path.startswith(prefix + "/"):
            return True
    return False


def _get(path: str, timeout: float = 6.0):
    """GET the portal, or say exactly why it could not be reached.

    Returns (body_text, error). One of the two is always set. The distinction
    matters and is easy to lose: a timeout and a refused connection are the
    same two words to a page and completely different problems to fix.
    """
    import urllib.error
    import urllib.request
    url = SARA_BASE + path
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return r.read().decode("utf-8", "replace"), ""
    except urllib.error.HTTPError as exc:
        return "", "HTTP %d from the portal" % exc.code
    except urllib.error.URLError as exc:
        return "", "%s: %s" % (type(exc.reason).__name__, exc.reason)
    except OSError as exc:
        return "", "%s: %s" % (type(exc).__name__, exc)


def status() -> dict:
    """One JSON object: is the portal there, and which of the three answered.

    Written to be useful while the portal is down, which is most of the time
    right now. It probes each page separately instead of reporting one verdict
    for the whole host, because the portal can answer /api/wt/registry while
    a page times out, and "the portal is down" would be the wrong sentence.
    """
    out = {"base": SARA_BASE, "host": SARA_HOST, "reachable": False,
           "pages": {}, "checked": now()}
    for key, (route, what) in sorted(PAGES.items()):
        body, err = _get(portal_path(key))
        out["pages"][key] = {"route": route, "what": what,
                             "ok": bool(body), "error": err,
                             "bytes": len(body)}
        if body:
            out["reachable"] = True
    if not out["reachable"]:
        errors = {p["error"] for p in out["pages"].values() if p["error"]}
        # Every page failing the same way is one fact about the host, not three
        # facts about three pages. Say it once.
        if len(errors) == 1:
            out["verdict"] = "the portal did not answer: %s" % errors.pop()
        else:
            out["verdict"] = "the portal answered on no page"
    else:
        out["verdict"] = "the portal answered"
    return out


def page(kind: str) -> dict:
    """The payload behind one of the three pages, as JSON."""
    if kind not in PAGES:
        return {"error": "no such page", "known": sorted(PAGES)}
    route, what = PAGES[kind]
    # `route` is this box's own path and is what the page is called here. The
    # fetch goes to the portal's name for it, which is a different string --
    # see PORTAL_PATHS. Reporting only one of the two hides which machine was
    # actually asked, so both are in the payload.
    body, err = _get(portal_path(kind))
    return {"route": route, "portal_route": portal_path(kind), "what": what,
            "ok": bool(body), "error": err,
            "checked": now(), "body": body[:200000]}


def now() -> str:
    from datetime import datetime
    return datetime.now().astimezone().isoformat(timespec="seconds")


def _html(title: str, body: str) -> str:
    """A whole page. The server's ROUTES table holds functions that return
    text, not JSON: putting a dict there produced a raw "HTTP/1" line as the
    body and a 500 saying a bytes-like object was required. Only json_routes
    returns dicts."""
    return (
        "<!doctype html><meta charset=utf-8>"
        '<link rel="stylesheet" href="/fonts/thai.css">'
        "<title>%s</title>"
        "<style>body{font:15px/1.6 system-ui,sans-serif;margin:2rem auto;max-width:60rem;"
        "padding:0 1rem;color:#1c1c1c}h1{font-size:1.3rem}code{background:#f2f2f2;padding:.1rem .3rem}"
        "td{padding:.2rem .6rem;border-bottom:1px solid #e4e4e4}ok{color:#1a7f37}"
        "bad{color:#b42318}small{color:#666}</style>"
        '<script src="/fonts/thai-text.js" defer></script>'
        "<h1>%s</h1>%s<p><small>%s</small></p>" % (title, title, body, SARA_BASE)
    )


def render_index(q=None) -> str:
    """The /sara index. Takes a query dict and ignores it.

    The parameter is named `q` and never read, and that is deliberate: the
    server decides whether to pass the query by counting the handler's
    positional parameters, so a handler with none is called bare and one with
    any is called with the query dict. A lambda capturing `key` and accepting
    an ignored argument is how a handler stays callable either way.
    """
    st = status()
    rows = []
    for key, (route, what) in sorted(PAGES.items()):
        p = st["pages"].get(key, {})
        mark = ('<span class="ok">answers</span>' if p.get("ok")
                else '<span class="bad">%s</span>' % (p.get("error") or "no answer"))
        rows.append("<tr><td><a href='%s'>%s</a></td><td>%s</td><td>%s</td></tr>"
                    % (route, route, what, mark))
    return _html("Windows portal: ps1 / ms / gs",
                 "<p>%s</p><table>%s</table>"
                 % (st.get("verdict", ""), "".join(rows)))


def render_page(kind, q=None) -> str:
    """One of the three pages. `kind` is fixed by the closure that registers it;
    `q` exists so the server's query check is satisfied and ignored."""
    data = page(kind)
    route, what = PAGES.get(kind, (kind, ""))
    body = data.get("body") or ""
    if data.get("ok"):
        shown = "<pre style='white-space:pre-wrap;max-height:60vh;overflow:auto'>%s</pre>" % (
            body[:60000].replace("&", "&amp;").replace("<", "&lt;"))
    else:
        shown = "<p class='bad'>%s</p>" % data.get("error", "no answer")
    return _html("Windows portal: %s" % route, "<p>%s</p>%s" % (what, shown))


def register(routes: dict, json_routes: dict) -> None:
    """Add the /sara routes to the server's two tables.

    `routes` maps a path to a function returning HTML text; `json_routes` maps a
    path to a function returning something json.dumps accepts. Both tables hold
    callables, and both are called by `_call_route`, which inspects the
    handler's signature and passes the parsed query dict if it has a positional
    parameter. Every handler below therefore names that parameter and ignores
    it; a handler that treats it as its own argument gets a dict where it
    wanted a string, and fails with "cannot use 'dict' as a dict key".

    A path already present is left alone. whatisthis_web.py registers its own
    /sara index before calling this, and overwriting it would replace a working
    page with one that fetches over the network.
    """
    for key, (route, _what) in sorted(PAGES.items()):
        routes.setdefault(route, (lambda q=None, k=key: render_page(k)))
    routes.setdefault("/sara", render_index)
    json_routes.setdefault("/sara/status.json", status)


# ------------------------------------------------------------ shared assets
# Added 2026-10-08. `airflowview.py` imports CSS and JS from here to reuse one
# sheet instead of carrying its own, and the import failed until both existed --
# which is why /airflow answered 500. Recovering a module from its call sites
# means recovering *all* of its callers, not the ones a search happened to find.
#
# The stylesheet is the same one whatisthis_web.py carries. That duplication is
# deliberate and pre-existing: whatisthis_web cannot import sara_pages (sara_pages
# is imported by it), so one of the two has to hold the literal. It already has a
# `@media (max-width:620px)` block, which is what makes these pages usable on a
# phone -- narrow padding, 40px touch targets, and tables that break inside
# their card rather than widening the page.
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

# The shared script. Deliberately tiny and deliberately inert: it refreshes a
# page that is showing live state and nothing else. Anything that acted on a
# click would need to be sure about the token and the verb, and the page that
# needs that already has its own handlers.
JS = """
(function () {
  var el = document.getElementById('auto');
  if (!el) return;
  var secs = parseInt(el.getAttribute('data-seconds') || '0', 10);
  if (!secs) return;
  // A page that is being read is not a page that should change underneath the
  // reader, so refresh only while it is hidden, and never more than once a
  // minute even then.
  setInterval(function () {
    if (document.hidden && !document.querySelector('input,textarea,[contenteditable]'))
      location.reload();
  }, Math.max(secs, 60) * 1000);
})();
"""

# --------------------------------------------------------------- the API relay
def api(rest: str, command: str, body: bytes | None, token: str) -> tuple[int, bytes, str]:
    """Forward one portal API call to the host that runs PS1 / MS / GS.

    Added 2026-10-08 after `whatisthis_web.py` turned out to call it: it was
    written without this function because the call sites were recovered only
    partly, and three pages answered 500 for as long as that lasted. The lesson
    is not "read more call sites" -- it is that a module replaced from scratch
    has to satisfy every caller, and the only way to know them all is to look.

    `rest` is the path with `/sara/api` already stripped, so it arrives here as
    `/tools/health` and is appended to SARA_BASE unchanged. The web token
    travels with it because the portal requires one and has no session here.

    Returns (status, payload, content_type). It never raises: an exception at
    this point is a traceback in the server log and an empty response to
    whoever was asking, when the honest answer is a 502 and the reason.
    """
    import urllib.error
    import urllib.request
    path = rest if rest.startswith("/") else "/" + rest
    url = SARA_BASE + path
    req = urllib.request.Request(url, data=body,
                                 method=(command or "GET").upper())
    if token:
        req.add_header("X-Web-Token", token)
        # The portal also accepts it as a query parameter, which is the form
        # its own pages use. Sending both costs nothing and covers a portal
        # that only checks one of them.
        url += ("&" if "?" in url else "?") + "token=" + urllib.parse.quote(token)
        req.full_url = url
    req.add_header("Host", SARA_HOST)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return (r.status, r.read(),
                    r.headers.get("Content-Type", "application/json"))
    except urllib.error.HTTPError as exc:
        # A 401 from the portal is real information -- the token is wrong or
        # has rotated -- and passing it through is what lets the caller say so.
        return (exc.code, exc.read() or b'{"error":"portal returned %d"}' % exc.code,
                exc.headers.get("Content-Type", "application/json")
                if exc.headers else "application/json")
    except Exception as exc:  # noqa: BLE001 - the reason is the message
        payload = json.dumps({"error": "%s: %s" % (type(exc).__name__, exc),
                              "portal": SARA_BASE, "path": path},
                             ensure_ascii=False).encode()
        return 502, payload, "application/json"


def describe() -> dict:
    """What this module is configured to reach. For the pages and health.py."""
    return {
        "host": SARA_HOST,
        "base": SARA_BASE,
        "pages": {k: v[0] for k, v in sorted(PAGES.items())},
        "status_route": "/sara/status.json",
        "portal_api_prefix": PORTAL_API_PREFIX,
    }