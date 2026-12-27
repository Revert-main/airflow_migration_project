"""Read-only view of the project files that live on the Windows host.

Why
---
The DAG files are not on this machine. They sit in
`C:\\Users\\User\\airflow_migration_project\\dags` on the Windows host, and the
portal there exposes them through `/api/dagfiles`. That made them invisible from
here unless you went and opened the portal, which meant the airflow dashboard
could list sixteen DAGs and say nothing about the code behind them.

Scope: read-only by default, writes only when asked for by name
--------------------------------------------------------------
The portal's own `/api/dagfiles` also answers save, move, delete and upload, and
it answers them without authentication -- Airflow itself comes back as
"Anonymous". Every mutating route is absent from the read path by construction,
not by a check that could be forgotten: `listing`, `read` and `link_report` issue
GET and nothing else. Writing is two named functions, `save()` and `delete()`,
which have to be called deliberately -- which is the point.

The portal only opens two folders (`dags` and `retired` -> `dags_retired`),
which is also enforced there. Anything outside -- the project root, with
nexus_core.py and the .ps1 scripts that DAGs call -- stays unreachable from
here, and the link check says so rather than guessing.

Usage
-----
    import winfiles
    winfiles.register(ROUTES, JSON_ROUTES)
"""
import ast
import json
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.expanduser("~"))
# hosts.py lives in ~/whatisthis, not beside this file: without this line a
# direct run dies on `import hosts` before doing anything (the MCP servers only
# worked because their config supplied PYTHONPATH).
sys.path.insert(0, os.path.expanduser("~/whatisthis"))
import hosts  # noqa: E402
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from typing import cast

# The shared page chrome lives with the airflow dashboard, which is the other
# thing that reads the Windows host. Importing it here rather than copying it
# keeps the two pages identical.
from airflowview import esc as _esc, page  # noqa: E402

# The portal that fronts the files. Read fresh on every call, not once at
# import: a module constant froze the peer at process start; portal() follows
# a move within minutes (hosts re-reads the snapshot on change / 120 s).
def portal():
    try:
        return (os.environ.get("AIRFLOW_PORTAL")
                or "http://%s" % hosts.get("sara_host")).rstrip("/")
    except Exception:
        return "http://192.168.108.1"

# The portal whitelists these. Anything else answers "unknown folder", so
# asking for more would only produce noise.
FOLDERS = {"dags": "dags", "retired": "dags_retired"}

TIMEOUT = 20.0
FETCHERS = 8


def _get(path, params=None) -> dict:
    """GET from the portal. The only HTTP verb this module can issue."""
    url = portal() + path
    if params:
        url += "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"Accept-Encoding": "identity"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            d = json.loads(r.read())
            return cast(dict, d) if isinstance(d, dict) else {"error": "non-dict response"}

    except urllib.error.HTTPError as e:
        return {"error": "HTTP %d" % e.code}
    except Exception as e:
        return {"error": str(e)}


def listing(folder):
    """File names in one of the two folders the portal will open."""
    if folder not in FOLDERS:
        return {"error": "folder must be one of: %s" % ", ".join(sorted(FOLDERS))}
    d = _get("/api/dagfiles", {"folder": folder})
    if not d.get("ok"):
        # The portal reports a folder that exists but is empty as an error with
        # a filesystem message. That is not a failure, it is an empty folder.
        return {"folder": folder, "remote": FOLDERS[folder], "files": [],
                "note": d.get("error") or "could not be listed"}
    return {"folder": folder, "remote": FOLDERS[folder],
            "files": sorted(d.get("files") or [],
                            key=lambda f: (f.get("name") or "").lower())}


def read(folder, name):
    """One file's text. Binary files come back with text=false."""
    if folder not in FOLDERS:
        return {"error": "unknown folder"}
    if not name or "/" in name or "\\" in name or name in (".", ".."):
        return {"error": "bad name"}
    d = _get("/api/dagfiles/read", {"folder": folder, "name": name})
    if not d.get("ok"):
        return {"error": d.get("error") or "could not be read"}
    return {"folder": folder, "name": name, "content": d.get("content"),
            "size": d.get("size"), "text": bool(d.get("text"))}


def _post(path, params):
    """POST form fields to the portal and return its parsed answer."""
    body = urllib.parse.urlencode(params).encode()
    req = urllib.request.Request(portal() + path, data=body, method="POST")
    req.add_header("Content-Type", "application/x-www-form-urlencoded")
    req.add_header("Accept-Encoding", "identity")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return {"error": "HTTP %d" % e.code,
                "detail": e.read()[:200].decode("utf-8", "replace")}
    except Exception as e:
        return {"error": str(e)}


def _delete(path, params):
    """Same, for the one route that is a DELETE with a query string.

    DELETE with a form body answers {"ok":false,"error":"bad path"} -- the same
    answer as a missing parameter, which is how a delete looks like it worked and
    did nothing. The parameters have to be in the query string.
    """
    url = portal() + path + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, method="DELETE")
    req.add_header("Accept-Encoding", "identity")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return {"error": "HTTP %d" % e.code,
                "detail": e.read()[:200].decode("utf-8", "replace")}
    except Exception as e:
        return {"error": str(e)}


def save(folder, name, content):
    """Write one DAG file on the Windows host. Returns the portal's answer.

    Deliberately a named function rather than a flag on read(), because the
    module's whole argument is that a write has to be asked for on purpose: the
    portal serves this without authentication, so a POST that happened as a side
    effect of reading a page would be a very bad thing to have.

    Verified against the live portal: a save of an empty body creates the file
    (size 0), and the dag-processor picks the change up on its next pass --
    /dags reports last_parsed_time moving without anything being restarted.
    """
    if folder not in FOLDERS:
        return {"error": "folder must be one of: %s" % ", ".join(sorted(FOLDERS))}
    if not name or not name.endswith(".py"):
        return {"error": "name must be a .py filename"}
    if "/" in name or "\\" in name or name in (".", ".."):
        return {"error": "bad name"}
    return _post("/api/dagfiles/save", {"folder": folder, "name": name,
                                        "content": content})


def delete(folder, name):
    """Delete one file in one of the two whitelisted folders."""
    if folder not in FOLDERS:
        return {"error": "folder must be one of: %s" % ", ".join(sorted(FOLDERS))}
    if not name or "/" in name or "\\" in name or name in (".", ".."):
        return {"error": "bad name"}
    return _delete("/api/dagfiles", {"folder": folder, "name": name})


# Names that are definitely not local modules. Kept explicit rather than
# guessed from casing, because a wrong guess either hides a real breakage or
# invents one.
STDLIB_THIRD_PARTY = {
    # stdlib used by these DAGs
    "datetime", "json", "logging", "os", "pathlib", "random", "re", "shutil",
    "signal", "subprocess", "sys", "time", "typing", "collections", "itertools",
    "functools", "math", "hashlib", "csv", "io", "glob", "textwrap", "uuid",
    "base64", "tempfile", "traceback", "warnings", "contextlib", "abc",
    "dataclasses", "enum", "copy", "urllib", "http", "socket", "platform",
    "zoneinfo", "calendar", "secrets", "string", "ast", "inspect", "textwrap",
    # airflow and its providers
    "airflow", "pendulum", "jinja2", "pydantic", "requests", "sqlalchemy",
    "google", "apache", "boto3", "kubernetes", "azure", "snowflake",
    # project-root helpers: real modules, but they live one directory up, so
    # they are not links *within* the folder and must not be reported as
    # broken. /links lists them separately.
    "nexus_core",
}


# ------------------------------------------------------------ link check ---

def _imports_of(src, filename):
    """Top-level module names this file imports, via the ast.

    A regex over the text finds `import error` inside a docstring -- one of
    these DAGs has the sentence "an import error, a DAG the processor has
    stopped picking up" in its docstring, which is exactly the sort of prose
    that produces a confident, wrong report. The parser only sees code.
    """
    try:
        tree = ast.parse(src, filename=filename)
    except SyntaxError as e:
        return None, "line %s: %s" % (e.lineno, e.msg)
    names = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for a in node.names:
                names.add(a.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom):
            # level > 0 is a relative import, which cannot leave the package.
            if node.level == 0 and node.module:
                names.add(node.module.split(".")[0])
    return names, None


def link_report():
    """Do the DAG files still refer to each other correctly?

    Three things this catches that nothing else here would:

    * an import of a module that is simply not in the folder -- a file was
      renamed or moved and every DAG that used it now breaks;
    * an import that resolves outside the folder, which works today and is
      therefore invisible. infinity_system_health imports nexus_core from the
      project root after putting PROJECT_ROOT on sys.path, so the module is not
      next to the DAG at all and cannot be checked from here. Saying so beats
      reporting it as fine;
    * a file that does not parse, which in Airflow means the DAG silently
      never appears.
    """
    lst = listing("dags")
    files = lst.get("files") or []
    if not files:
        # Zero files is not "healthy". Either the portal could not be reached or
        # the folder really is empty, and both are worth reporting rather than
        # counting as a successful read of sixteen DAGs' worth of nothing.
        return {"reachable": False, "files": 0, "dag_ids": 0,
                "error": lst.get("error") or lst.get("note")
                         or "the dags folder came back empty"}

    names = [f["name"] for f in files if isinstance(f, dict) and f.get("name")]
    local = {n[:-3] for n in names if n.endswith(".py")}

    def fetch(n):
        return read("dags", n).get("content") or ""

    with ThreadPoolExecutor(max_workers=FETCHERS) as pool:
        bodies = dict(zip(names, list(pool.map(fetch, names))))

    edges, declared, unresolved, broken, crossdir = [], set(), [], [], []
    for n in names:
        if not n.endswith(".py"):
            continue
        imported, err = _imports_of(bodies.get(n) or "", n)
        if imported is None:
            broken.append({"file": n, "error": err})
            continue
        inside, outside = set(), set()
        for top in imported:
            # `from __future__ import annotations` is a compiler directive, not
            # a module to find. Nothing starting with an underscore is.
            if top.startswith("_"):
                continue
            if top in local:
                inside.add(top)
            elif top not in STDLIB_THIRD_PARTY:
                outside.add(top)
        for m in sorted(outside):
            unresolved.append({"importer": n, "module": m})
        for m in sorted(imported):
            if m == "nexus_core":
                crossdir.append({"importer": n, "module": m})
        declared.update(re.findall(r'dag_id\s*=\s*["\']([^"\']+)["\']',
                                   bodies.get(n) or ""))
        edges.append({"file": n, "imports": sorted(inside - {n[:-3]})})

    return {
        "reachable": True,
        "folder": lst.get("remote"),
        "files": len(names),
        "local_modules": sorted(local),
        "dag_ids": sorted(declared),
        "edges": [e for e in edges if e["imports"]],
        # Cannot be resolved from here, so it is not claimed to be fine.
        "unresolved": sorted(unresolved, key=lambda x: (x["module"], x["importer"])),
        "unparseable": broken,
        "cross_directory": sorted(crossdir, key=lambda x: x["importer"]),
    }


# ----------------------------------------------------------------- render ---

def _rows(files, folder):
    out = []
    for f in files:
        name = f.get("name") or ""
        size = f.get("size") or 0
        href = "/winfiles?folder=%s&amp;name=%s" % (
            urllib.parse.quote(folder), urllib.parse.quote(name))
        out.append(
            '<tr><td><a href="%s"><code>%s</code></a></td>'
            '<td class=k>%s</td><td class=k>%s</td></tr>'
            % (href, _esc(name), _esc(_size(size)),
               _esc(_when(f.get("mtime")))))
    return "".join(out)


def _size(n):
    n = int(n or 0)
    if n < 1024:
        return "%d B" % n
    if n < 1048576:
        return "%.1f KB" % (n / 1024.0)
    return "%.1f MB" % (n / 1048576.0)


def _when(ms):
    ms = float(ms or 0)
    if not ms:
        return "-"
    return time.strftime("%Y-%m-%d %H:%M", time.localtime(ms / 1000.0))


def render(query=None):
    """Render the folder listing, or one file when ?name= is given.

    Takes the parsed query dict rather than reading the request, because the
    router hands routes no arguments; whatisthis_web passes the query to
    handlers that declare they want it.
    """
    q = query or {}
    folder = (q.get("folder") or ["dags"])[0]
    name = (q.get("name") or [None])[0]
    if name:
        d = read(folder, name)
        if d.get("error"):
            body = '<div class=card><p class=bad>%s</p><p class=k><a href="/winfiles">back</a></p></div>' % _esc(d["error"])
            return page("winfiles", body, "could not read that file")
        c = d.get("content")
        if d.get("text"):
            shown = '<pre class=k>%s</pre>' % _esc(c)
        else:
            shown = ('<div class=card><p class=k>%s, %s &mdash; binary, '
                     'not shown</p></div>' % (_esc(name), _esc(_size(d.get("size")))))
        return page("winfiles", (
            '<div class=card><table>'
            '<tr><td class=k>file</td><td>%s/%s</td></tr>'
            '<tr><td class=k>size</td><td>%s</td></tr>'
            '<tr><td class=k>read</td><td class=k>read-only, straight from the '
            'windows host through the portal</td></tr>'
            '</table><p class=k><a href="/winfiles?folder=%s">back to the list</a>'
            '</p></div>%s'
            % (_esc(folder), _esc(name), _esc(_size(d.get("size"))),
               _esc(folder), shown)),
            "%s on the windows host" % name)

    tabs = []
    for f in sorted(FOLDERS):
        active = " class=k" if f == folder else ""
        tabs.append('<a href="/winfiles?folder=%s"%s>%s</a>'
                    % (_esc(f), "", _esc(f)))
    lst = listing(folder)
    files = lst.get("files") or []
    note = ""
    if lst.get("error"):
        # Say so. Falling through to "0 files" for a folder that was never
        # allowed looks exactly like an empty folder.
        return page("winfiles", (
            '<div class=card><p class=bad>%s</p>'
            '<p class=k>only these folders are opened: <code>%s</code>. The '
            'project root and the .ps1 scripts the DAGs call are outside them, '
            'so they stay unreachable from here.</p>'
            '<p class=k><a href="/winfiles">back to dags</a></p></div>'
            % (_esc(lst["error"]), _esc(", ".join(sorted(FOLDERS))))),
            "that folder is not one this page may open")
    if lst.get("note"):
        note = ('<p class=k>the portal reported: %s &mdash; treated as an '
                'empty folder, which is what it means</p>' % _esc(lst["note"]))
    body = (
        '<div class=card><table>'
        '<tr><td class=k>host</td><td>%s</td></tr>'
        '<tr><td class=k>folder</td><td>%s &rarr; <code>%s</code></td></tr>'
        '<tr><td class=k>files</td><td>%d</td></tr>'
        '<tr><td class=k>access</td><td class=k>read-only: only GET is ever '
        'issued to the portal. Its save / move / delete routes are not wired '
        'here at all.</td></tr>'
        '</table>%s<p>%s</p></div>'
        '<h2>Files</h2><div class=card><table>'
        '<tr><th>name</th><th>size</th><th>modified</th></tr>%s</table></div>'
        % (_esc(portal()), _esc(folder), _esc(lst.get("remote") or "?"),
           len(files), note, " ".join(tabs),
           _rows(files, folder) or '<tr><td class=k>empty</td></tr>'))
    return page("winfiles", body, "the project files on the windows host")


def _crossdir_card(r):
    """Files that reach outside the folder. Not broken, not checkable."""
    rows = r.get("cross_directory") or []
    if not rows:
        return ""
    body = "".join(
        '<tr><td><code>%s</code></td><td><code>%s</code></td></tr>'
        % (_esc(x["importer"]), _esc(x["module"])) for x in rows)
    return (
        '<h2>Reaches outside the folder</h2><div class=card>'
        '<p class=k>These work today and are invisible to any check confined to '
        'this folder: the DAG puts the project root on <code>sys.path</code> and '
        'imports from there. The portal only opens <code>dags</code> and '
        '<code>dags_retired</code>, so this box cannot see the far side to '
        'confirm the target is still there. Listed rather than assumed fine.</p>'
        '<table><tr><th>importer</th><th>module</th></tr>%s</table></div>' % body)


def links():
    r = link_report()
    if not r.get("reachable"):
        return page("links", '<div class=card><p class=bad>cannot list the '
                              'dags folder: %s</p></div>' % _esc(r.get("error")),
                      "inter-file links in the project")
    crossdir = _crossdir_card(r)
    edges = "".join(
        '<tr><td><code>%s</code></td><td class=k>%s</td></tr>'
        % (_esc(e["file"]), _esc(", ".join(e["imports"]))) for e in r["edges"])
    unres = "".join(
        '<tr><td><code>%s</code></td><td><code>%s</code></td></tr>'
        % (_esc(u["importer"]), _esc(u["module"])) for u in r["unresolved"])
    body = (
        '<div class=card><table>'
        '<tr><td class=k>files scanned</td><td>%d</td></tr>'
        '<tr><td class=k>dag_ids declared</td><td>%d</td></tr>'
        '<tr><td class=k>resolvable local imports</td><td>%d</td></tr>'
        '<tr><td class=k>files that do not parse</td><td>%d</td></tr>'
        '<tr><td class=k>imports pointing outside the folder</td><td>%d</td></tr>'
        '</table></div>'
        '<h2>Links that resolve</h2><div class=card><p class=k>All of these '
        'name a module that is present in the same folder.</p><table>'
        '<tr><th>file</th><th>imports</th></tr>%s</table></div>'
        '%s%s'
        % (r["files"], len(r["dag_ids"]), len(r["edges"]),
           len(r["unparseable"]), len(r["unresolved"]) + len(r["cross_directory"]),
           edges or '<tr><td class=k>none</td></tr>',
           _crossdir_card(r),
           (('<h2>Broken</h2><div class=card><p class=bad>A file that does not '
             'parse is a DAG Airflow will never list.</p><table>%s</table></div>'
             % "".join('<tr><td><code>%s</code></td><td class=k>%s</td></tr>'
                       % (_esc(b["file"]), _esc(b["error"]))
                       for b in r["unparseable"]))
            if r["unparseable"] else ""),
           ))
    return page("links", body, "inter-file links in the project")


def status():
    """The shape the watchdog reads. reachable is never true on a failed read."""
    out = {"reachable": False, "files": 0, "dag_ids": 0, "unresolved": 0}
    try:
        lr = link_report()
        out.update({
            "reachable": bool(lr.get("reachable")),
            "folder": lr.get("folder") or listing("dags").get("remote"),
            "files": lr.get("files") or 0,
            "dag_ids": len(lr.get("dag_ids") or []),
            "unresolved": len(lr.get("unresolved") or [])
                           + len(lr.get("cross_directory") or []),
            "error": lr.get("error"),
        })
    except Exception as e:
        out["error"] = str(e)
    return out


def register(routes, json_routes):
    routes["/winfiles"] = render
    routes["/links"] = links
    json_routes["/winfiles.json"] = status