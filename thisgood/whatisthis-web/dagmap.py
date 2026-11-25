#!/usr/bin/env python3
"""dagmap - what each DAG file does, and how its tasks are wired.

The question this page answers is "which file is this, and what happens when it
runs". Both answers are read from the files themselves rather than maintained
by hand, because a second copy of the truth is the thing that goes stale first:

  * the module docstring says what the file is for;
  * the `@dag(...)` decorator says which DAG it defines, on what schedule;
  * the `@task` functions inside it say what the steps are, and the calls at
    the bottom of the DAG function say what depends on what.

The edges are parsed from the DAG function body rather than from Airflow. The
REST API can say which tasks exist in a run but not which depends on which,
and TaskFlow wires them through return values -- `code = do_code(run_dir, plan)`
- so the dependency is a call argument, not a `>>` line.

Live state (last run, per-task states) comes from airflowview, which talks to
the real API-server. When that is unreachable the file half still renders: the
map of the code does not depend on a running scheduler, only the colours do.
"""
import ast
import datetime
import html
import os
import urllib.parse

try:
    import airflowview
except Exception:                             # pragma: no cover
    airflowview = None

try:
    import winfiles
except Exception:                             # pragma: no cover
    winfiles = None


HERE = os.path.dirname(os.path.abspath(__file__))
FOLDERS = ("dags", "retired")

# The clocks an operator of this stack actually lives by. Fixed offsets rather
# than zone names on purpose: UTC-5 with no DST rule would be wrong twice a
# year, and a clock panel that silently shifts is worse than one that never
# pretends to know about summer.
CLOCKS = (
    ("UTC", 0, "the reference every log line is in"),
    ("UTC-4", -4, "US east, summer"),
    ("UTC-5", -5, "US east, winter"),
    ("UTC+7", 7, "this box, and the assistant's own timezone"),
)

STATE_CLASS = {
    "success": "ok", "failed": "bad", "running": "run",
    "queued": "wait", "skipped": "mute", "upstream_failed": "bad",
    "none": "mute", "up_for_retry": "wait", "deferred": "wait",
}


def esc(s):
    return html.escape(str(s if s is not None else ""), quote=True)


# ---------------------------------------------------------------- the clocks

def clocks():
    """Now, in every zone this page shows, with the local date spelled out.

    The date is per clock on purpose: UTC-4 is already on tomorrow while
    UTC+7 is still on today, and a single shared date makes the row look
    wrong for half of it.
    """
    now = datetime.datetime.now(datetime.timezone.utc)
    out = []
    for label, offset, note in CLOCKS:
        tz = datetime.timezone(datetime.timedelta(hours=offset))
        here = now.astimezone(tz)
        out.append({
            "label": label,
            "time": here.strftime("%H:%M:%S"),
            "date": here.strftime("%a %d %b"),
            "iso": here.isoformat(),
            "note": note,
        })
    return {"utc": now.isoformat(), "zones": out}


# ------------------------------------------------------------ parsing a file

def _decorator_name(d):
    """The name a decorator calls, for both `@task` and `@task(...)`.

    Airflow accepts either, and they are different nodes in the tree: a bare
    `@task` is a Name and `@task(...)` is a Call. Matching only the Call form
    quietly loses every task whose decorator needs no arguments -- which is
    most of them.
    """
    if isinstance(d, ast.Name):
        return d.id
    if isinstance(d, ast.Call) and isinstance(d.func, ast.Name):
        return d.func.id
    if isinstance(d, ast.Attribute):
        return d.attr
    return ""


def _decorator_kw(call):
    """Keyword arguments of a decorator call, as plain values."""
    out = {}
    if not isinstance(call, ast.Call):
        return out
    for kw in call.keywords:
        try:
            out[kw.arg] = ast.literal_eval(kw.value)
        except Exception:
            out[kw.arg] = None
    return out


def _first_sentence(text):
    """The first paragraph, trimmed - a docstring shown whole is a wall."""
    if not text:
        return ""
    body = text.strip().split("\n\n")[0]
    return " ".join(body.split())[:400]


def _task_docs(fn):
    return _first_sentence(ast.get_docstring(fn))


def _edges(body, tasks):
    """Which task feeds which, read from the calls in the DAG function.

    TaskFlow has no `>>` here: `brief = do_brief(run_dir)` makes do_brief a
    task whose output is the variable `brief`, and any later call that takes
    `brief` as an argument waits for it. The pass builds a variable-to-task map
    and joins it to each call's arguments.

    Both spellings of that join count. `load(x)` where `x = fetch()` resolves
    through the variable map; `load(fetch())` passes the upstream call inline
    and never touches it. Matching only the variable form is why every TaskFlow
    DAG that wires its steps inline -- which is the recommended way to write
    them -- drew as a row of unconnected boxes.

    `>>` is still handled, because a DAG that uses it is a DAG that uses it.
    """
    out = []
    produced = {}                    # variable name -> task id

    def _task_of(node):
        """The task a call expression runs, if it is one of ours.

        `extract_data.expand(...)` counts: dynamic task mapping is the
        recommended way to fan out, and reading only a bare Name call made
        every mapped DAG draw as unconnected boxes.
        """
        if not isinstance(node, ast.Call):
            return None
        f = node.func
        if isinstance(f, ast.Name):
            return f.id if f.id in tasks else None
        if isinstance(f, ast.Attribute) and isinstance(f.value, ast.Name):
            return f.value.id if f.value.id in tasks else None
        return None

    def _link(arg, consumer, acc):
        """Record the chain of dependencies that ends at `consumer`.

        `c(b(a()))` is two dependencies, a into b and b into c, not one.
        Reading only the outermost call drew the last hop and left the first
        task floating. The argument may also be a variable holding a previous
        result, or a list of either, so both are followed down.
        """
        if isinstance(arg, ast.Name):
            p = produced.get(arg.id)
            if p:
                acc.append((p, consumer))
            return
        if isinstance(arg, (ast.List, ast.Tuple, ast.Set)):
            for e in arg.elts:
                _link(e, consumer, acc)
            return
        if isinstance(arg, ast.Call):
            t = _task_of(arg)
            if not t:
                return
            for a in _call_args(arg):
                _link(a, t, acc)
            acc.append((t, consumer))

    def _call_args(call):
        """Positional and keyword arguments, which both carry dependencies.

        `transform_data.expand(extracted_item=extracted_data)` names the
        upstream in a keyword; scanning .args alone missed it.
        """
        return [a for a in call.args] + [k.value for k in call.keywords
                                         if k.arg is not None]

    def _record(call):
        f = call.func
        if isinstance(f, ast.Attribute) and f.attr in ("set_upstream",
                                                       "set_downstream"):
            # `check_memory(...).set_upstream(portal)` wires a task with no
            # argument passing at all, so the argument scan below never sees
            # it and the edge was dropped.
            inner = f.value
            task = _task_of(inner) if isinstance(inner, ast.Call) else None
            if isinstance(inner, ast.Call):
                _record(inner)
            if task:
                for arg in _call_args(call):
                    other = produced.get(arg.id) if isinstance(arg, ast.Name) else None
                    if other:
                        out.append((task, other) if f.attr == "set_downstream"
                                   else (other, task))
            return task
        task = _task_of(call)
        if not task:
            return None
        for arg in _call_args(call):
            _link(arg, task, out)
        return task

    def _ordered(node):
        """Nodes in source order, so `x = a()` is seen before `b(x)`."""
        for child in ast.iter_child_nodes(node):
            yield child
            yield from _ordered(child)

    for child in _ordered(body):
        if isinstance(child, ast.Assign) and isinstance(child.value, ast.Call):
            task = _record(child.value)
            if task:
                for t in child.targets:
                    if isinstance(t, ast.Name):
                        produced[t.id] = task
        elif isinstance(child, ast.Expr) and isinstance(child.value, ast.Call):
            _record(child.value)
        elif isinstance(child, ast.BinOp) and isinstance(child.op, ast.RShift):
            for a, b in _rshift_pairs(child):
                for x in _side_of(a, produced, tasks):
                    for y in _side_of(b, produced, tasks):
                        out.append((x, y))
    return [(a, b) for a, b in out if isinstance(b, str) and a != b]


def _kw(call):
    """Keyword arguments of a call, as plain values."""
    out = {}
    if not isinstance(call, ast.Call):
        return out
    for k in call.keywords:
        try:
            out[k.arg] = ast.literal_eval(k.value)
        except Exception:
            out[k.arg] = None
    return out


def _is_dag_call(node):
    """Whether a node is a call that builds a DAG, as `DAG` or `models.DAG`."""
    if not isinstance(node, ast.Call):
        return False
    f = node.func
    if isinstance(f, ast.Name):
        return f.id == "DAG"
    if isinstance(f, ast.Attribute):
        return f.attr == "DAG"
    return False


def _operator_task_id(call):
    """The task_id an operator call creates, if this call is one.

    Matched on the `Operator` suffix rather than a list of class names,
    because the whole provider ecosystem (standard, amazon, google, common
    sql, ...) is hundreds of classes and any fixed list is wrong within a
    release. The DAG call itself is excluded so it cannot pass for a task.
    """
    if not isinstance(call, ast.Call) or _is_dag_call(call):
        return None
    f = call.func
    name = f.id if isinstance(f, ast.Name) else (f.attr if isinstance(f, ast.Attribute) else "")
    if not name.endswith("Operator"):
        return None
    tid = _kw(call).get("task_id")
    return tid if isinstance(tid, str) and tid else None


def _names(node):
    """Every plain name mentioned in an expression, lists included."""
    if isinstance(node, ast.Name):
        return [node.id]
    if isinstance(node, (ast.List, ast.Tuple, ast.Set)):
        out = []
        for e in node.elts:
            out.extend(_names(e))
        return out
    return []


def _rshift_pairs(node):
    """(left, right) expression pairs for `a >> b >> c`.

    That parses as (a >> b) >> c, so the outer operator's left operand is
    another operator, not a name. Flattening down to the chain's terminal left
    operands is what stops `a >> b >> c` inventing a direct a->c edge, and
    returning expressions rather than names is what lets a caller tell
    `a >> b` (two variables) from `a() >> b()` (two task calls) apart.
    """
    if not (isinstance(node, ast.BinOp) and isinstance(node.op, ast.RShift)):
        return []
    left = node.left
    if isinstance(left, ast.BinOp) and isinstance(left.op, ast.RShift):
        pairs = _rshift_pairs(left)
        lefts = [left.right]
    else:
        pairs = []
        lefts = [left]
    rights = (node.right.elts
              if isinstance(node.right, (ast.List, ast.Tuple, ast.Set))
              else [node.right])
    return pairs + [(l, r) for l in lefts for r in rights]


def _side_of(node, produced, tasks):
    """Every task named on one side of a dependency operator.

    A side can be a variable holding a previous result, a bare task name, a
    call that runs a task, or a list of any of those.
    """
    if isinstance(node, ast.Call):
        f = node.func
        if isinstance(f, ast.Name) and f.id in tasks:
            return [f.id]
        if isinstance(f, ast.Attribute) and isinstance(f.value, ast.Name) \
           and f.value.id in tasks:
            return [f.value.id]
        return []
    if isinstance(node, ast.Name):
        if node.id in produced:
            return [produced[node.id]]
        return [node.id] if node.id in tasks else []
    if isinstance(node, (ast.List, ast.Tuple, ast.Set)):
        out = []
        for e in node.elts:
            out.extend(_side_of(e, produced, tasks))
        return out
    return []


def _classic_dags(tree):
    """DAGs written the pre-TaskFlow way.

    `with DAG(dag_id=...) as dag:` or `dag = DAG(...)`, tasks made by calling
    an operator class, dependencies written with >> or set_downstream. This is
    the shape every project still on the classic API has, and parsing only the
    @dag decorator made those DAGs render as nothing at all -- not as an error,
    just an absent card, which is how celery_smoke_test went missing while
    Airflow happily ran it.
    """
    found = {}
    for node in ast.walk(tree):
        call, scope = None, None
        if isinstance(node, ast.With) and node.items:
            c = node.items[0].context_expr
            if _is_dag_call(c):
                call = c
                scope = list(node.body)
        elif isinstance(node, ast.Assign) and _is_dag_call(node.value):
            call = node.value
            scope = list(tree.body)
        if call is None:
            continue

        kw = _kw(call)
        dag_id = kw.get("dag_id")
        if not isinstance(dag_id, str) or not dag_id:
            continue

        produced = {}
        tasks = []
        seen = set()
        edges = []
        seen_edges = set()

        def add_edge(a, b):
            if a and b and a != b and (a, b) not in seen_edges:
                seen_edges.add((a, b))
                edges.append([a, b])

        for st in scope or []:
            for n in ast.walk(st):
                if isinstance(n, ast.Assign) and isinstance(n.value, ast.Call):
                    tid = _operator_task_id(n.value)
                    if tid:
                        for t in n.targets:
                            if isinstance(t, ast.Name):
                                produced[t.id] = tid
                elif isinstance(n, ast.AnnAssign) and isinstance(n.value, ast.Call):
                    tid = _operator_task_id(n.value)
                    if tid and isinstance(n.target, ast.Name):
                        produced[n.target.id] = tid
                elif isinstance(n, ast.Call):
                    tid = _operator_task_id(n)
                    if tid and tid not in seen:
                        seen.add(tid)
                        tasks.append({"id": tid,
                                      "doc": n.func.id if isinstance(n.func, ast.Name)
                                      else getattr(n.func, "attr", "")})
                    f = n.func
                    if isinstance(f, ast.Attribute) and f.attr in ("set_downstream",
                                                                  "set_upstream"):
                        src = produced.get(getattr(f.value, "id", ""))
                        for arg in n.args:
                            for dst in _names(arg):
                                t = produced.get(dst)
                                if f.attr == "set_downstream":
                                    add_edge(src, t)
                                else:
                                    add_edge(t, src)
                elif isinstance(n, ast.BinOp) and isinstance(n.op, ast.RShift):
                    for a, b in _rshift_pairs(n):
                        for x in _side_of(a, produced, tasks):
                            for y in _side_of(b, produced, tasks):
                                add_edge(x, y)

        out = found.setdefault(dag_id, {
            "dag_id": dag_id,
            "schedule": kw.get("schedule"),
            "catchup": kw.get("catchup"),
            "max_active_runs": kw.get("max_active_runs"),
            "tags": kw.get("tags") or [],
            "edges": [],
            "doc": _first_sentence(kw.get("doc_md")),
        })
        if len(edges) > len(out["edges"]):
            out["edges"] = edges
        bucket = out.setdefault("_tasks", [])
        have = {x["id"] for x in bucket}
        for t in tasks:
            if t["id"] not in have:
                bucket.append(t)
                have.add(t["id"])
    return found


def parse_source(src):
    """Everything this page knows about one file, from its own text."""
    out = {"dags": [], "tasks": [], "doc": "", "error": ""}
    if not src:
        out["error"] = "file is empty or unreadable"
        return out
    try:
        tree = ast.parse(src)
    except SyntaxError as e:
        out["error"] = "does not parse: line %s: %s" % (e.lineno, e.msg)
        return out

    out["doc"] = _first_sentence(ast.get_docstring(tree))
    for node in tree.body:
        if not isinstance(node, ast.FunctionDef):
            continue
        decs = [d for d in node.decorator_list if isinstance(d, (ast.Call, ast.Name))]
        kw = {}
        for d in decs:
            kw.update(_decorator_kw(d))
        if not any(_decorator_name(d) == "dag" for d in decs):
            continue
        tasks = [n.name for n in ast.walk(node)
                 if isinstance(n, ast.FunctionDef)
                 and any(_decorator_name(d) == "task" for d in n.decorator_list)]
        edges = []
        seen = set()
        for a, b in _edges(node, tasks):
            if (a, b) not in seen:
                seen.add((a, b))
                edges.append([a, b])
        out["dags"].append({
            "dag_id": kw.get("dag_id") or node.name,
            "schedule": kw.get("schedule"),
            "catchup": kw.get("catchup"),
            "max_active_runs": kw.get("max_active_runs"),
            "tags": kw.get("tags") or [],
            "edges": edges,
            "doc": _first_sentence(ast.get_docstring(node) or kw.get("doc_md")),
        })
        for t in tasks:
            fn = next(n for n in ast.walk(node)
                      if isinstance(n, ast.FunctionDef) and n.name == t)
            out["tasks"].append({"id": t, "doc": _task_docs(fn)})

    known = {d["dag_id"] for d in out["dags"]}
    for dag_id, d in _classic_dags(tree).items():
        if dag_id not in known:
            out["dags"].append({k: v for k, v in d.items()
                                if not k.startswith("_")})
            known.add(dag_id)
        have = {t["id"] for t in out["tasks"]}
        for t in d.get("_tasks") or []:
            if t["id"] not in have:
                out["tasks"].append(t)
                have.add(t["id"])
    return out


# ------------------------------------------------------------ live behaviour

def _live():
    """Last run per DAG, and its task states. Empty when the API is down."""
    if airflowview is None:
        return {}
    rows, err = (None, "airflowview not loaded")
    try:
        rows, err = airflowview.dag_rows()
    except Exception as e:                    # pragma: no cover
        err = str(e)
    if not rows:
        return {}
    live = {}
    for r in rows:
        if not isinstance(r, dict):
            continue
        dag_id = r.get("dag_id")
        if not dag_id:
            continue
        live[dag_id] = {
            "state": r.get("last_state"),
            "run_id": r.get("last_run"),
            "start": r.get("last_start"),
            "end": r.get("last_end"),
            "duration": r.get("last_duration"),
            "paused": r.get("paused"),
            "queued": r.get("queued"),
            "schedule": r.get("schedule"),
            "file": r.get("file"),
        }
    return live


def _task_states(dag_id, run_id):
    """State of every task in one run, keyed by task id."""
    if airflowview is None or not dag_id or not run_id:
        return {}
    try:
        d = airflowview._get("/dags/%s/dagRuns/%s/taskInstances?limit=200"
                             % (urllib.parse.quote(dag_id),
                                urllib.parse.quote(run_id)), timeout=12)
    except Exception:
        return {}
    out = {}
    for t in (d.get("task_instances") or []) if isinstance(d, dict) else []:
        if isinstance(t, dict) and t.get("task_id"):
            out[t["task_id"]] = {
                "state": t.get("state"),
                "start": t.get("start_date"),
                "end": t.get("end_date"),
                "try": t.get("try_number"),
            }
    return out


# ------------------------------------------------------------------ the data

def _parsed(folder):
    """Every python file in one folder, parsed once each.

    Same shape as the file entries `build` produces, so a caller can hand
    either list to `graph_for` without translating.
    """
    out = []
    if winfiles is None:
        return out
    listing = winfiles.listing(folder)
    files = listing.get("files") if isinstance(listing, dict) else None
    for f in files or []:
        if not isinstance(f, dict):
            continue
        name = f.get("name") or ""
        if not name.endswith(".py"):
            continue
        info = parse_source((winfiles.read(folder, name).get("content")) or "")
        out.append({"folder": folder, "name": name, "size": f.get("size"),
                    "mtime": f.get("mtime"), "doc": info["doc"],
                    "error": info["error"], "dags": info["dags"],
                    "tasks": info["tasks"]})
    return out


def build(selected=None):
    """The whole page's data: files, what they do, and where they are now."""
    if winfiles is None:
        return {"error": "winfiles module not loaded", "files": [], "clocks": clocks()}

    files = []
    for folder in FOLDERS:
        files.extend(_parsed(folder))

    live = _live()
    out = {
        "clocks": clocks(),
        "files": files,
        "live": live,
        "counts": {
            "files": len(files),
            "dags": sum(len(f["dags"]) for f in files),
            "tasks": sum(len(f["tasks"]) for f in files),
        },
    }
    if selected:
        out["selected"] = graph_for(selected, files)
    return out


def graph_for(dag_id, files=None):
    """Nodes and edges for one DAG, with the last run's task states on them.

    `files` is passed in so a page request reads each dag file once: without
    it this would fetch and parse the whole folder again per DAG, which on a
    20ms SMB read of 22 files is the difference between a page and a pause.
    """
    for f in (files if files is not None else
              [x for folder in FOLDERS for x in _parsed(folder)]):
        for d in f["dags"]:
            if d["dag_id"] != dag_id:
                continue
            live = _live().get(dag_id) or {}
            states = _task_states(dag_id, live.get("run_id"))
            nodes = []
            for t in f["tasks"]:
                st = states.get(t["id"]) or {}
                nodes.append({
                    "id": t["id"], "doc": t["doc"],
                    "state": st.get("state"),
                    "start": st.get("start"), "end": st.get("end"),
                    "try": st.get("try"),
                })
            return {"dag_id": dag_id, "file": f["name"], "folder": f["folder"],
                    "spec": d, "nodes": nodes, "edges": d.get("edges") or [],
                    "live": live}
    return {}


# -------------------------------------------------------------------- render

CSS = """
:root{--bg:#0d1117;--fg:#e6edf3;--dim:#8b949e;--line:#21262d;--card:#161b22;
--ok:#3fb950;--bad:#f85149;--run:#d29922;--wait:#8b949e;--accent:#58a6ff}
@media(prefers-color-scheme:light){:root{--bg:#f6f8fa;--fg:#1f2328;--dim:#656d76;
--line:#d0d7de;--card:#fff;--accent:#0969da}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.5 ui-sans-serif,system-ui,
 -apple-system,"Segoe UI",Roboto,sans-serif}
header{padding:22px 26px 14px;border-bottom:1px solid var(--line)}
h1{margin:0 0 4px;font-size:20px;letter-spacing:.3px}
.sub{color:var(--dim);margin:0;font-size:13px}
main{padding:20px 26px 60px;max-width:1500px}
.clocks{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;
 margin:0 0 22px}
.clock{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.clock .tz{font-size:11px;color:var(--dim);letter-spacing:1.4px;text-transform:uppercase}
.clock .t{font-size:26px;font-variant-numeric:tabular-nums;margin:2px 0}
.clock .d{font-size:12px;color:var(--dim)}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;
 padding:14px 16px;margin-bottom:12px}
.card.err{border-color:var(--bad)}
.card h2{margin:0 0 2px;font-size:15px;font-weight:600}
.card h2 a{color:var(--fg);text-decoration:none}
.card h2 a:hover{color:var(--accent);text-decoration:underline}
.meta{color:var(--dim);font-size:12px;display:flex;flex-wrap:wrap;gap:12px;margin:6px 0}
.doc{font-size:13px;margin:6px 0 0;color:var(--fg)}
.pill{display:inline-flex;align-items:center;gap:5px;font-size:11px;padding:2px 9px;
 border-radius:999px;border:1px solid var(--line);letter-spacing:.3px}
.pill.ok{color:var(--ok);border-color:var(--ok)}
.pill.bad{color:var(--bad);border-color:var(--bad)}
.pill.run{color:var(--run);border-color:var(--run)}
.pill.wait,.pill.mute{color:var(--dim)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;margin-top:10px}
.node{border:1px solid var(--line);border-radius:9px;padding:9px 11px;background:#0b0f14}
@media(prefers-color-scheme:light){.node{background:#fbfcfd}}
.node .n{font-size:13px;font-weight:600;display:flex;justify-content:space-between;gap:8px}
.node .d{font-size:11px;color:var(--dim);margin-top:3px}
.node.ok{border-left:3px solid var(--ok)}.node.bad{border-left:3px solid var(--bad)}
.node.run{border-left:3px solid var(--run)}.node.mute{border-left:3px solid var(--line)}
.graph{background:var(--card);border:1px solid var(--line);border-radius:12px;
 padding:12px;margin-bottom:18px;overflow:auto}
.mmd{text-align:center;padding:4px 0}
.mmd svg{max-width:100%;height:auto}
.mmd:not([data-processed]){color:var(--dim);font:12px/1.45 ui-monospace,monospace;
 text-align:left;white-space:pre-wrap;word-break:break-word}
.bars{font-size:11px;color:var(--dim);margin-top:6px}
.bars span{display:inline-block;height:4px;border-radius:2px;margin-right:3px;vertical-align:middle}
a.link{color:var(--accent)}
.legend{color:var(--dim);font-size:12px;margin-top:8px}
"""


def _one(q, name, default=""):
    """A query value as a plain string.

    The router hands every handler a dict of lists, because that is what
    parse_qs hands back, so ?dag=infinity_sync arrives here as
    ["infinity_sync"]. Comparing a dag_id against that list never matches,
    so graph_for returned {} and the page quietly fell back to the file list
    -- no error, no empty graph, just a link that looked broken. airflowview
    unwraps for the same reason; every handler has to do it itself.
    """
    v = (q or {}).get(name)
    if isinstance(v, list):
        v = v[0] if v else default
    return v if isinstance(v, str) else default


def _pill(state):
    s = str(state or "none")
    return '<span class="pill %s">%s</span>' % (STATE_CLASS.get(s, "wait"), esc(s))


def _mermaid(g):
    """A flowchart of the task graph, coloured by the last run's states.

    Task ids are airflow names, not identifiers: they carry dots, brackets,
    dashes and sometimes spaces, none of which mermaid accepts as a node id.
    Feeding it one raw made it throw at parse time, the promise below was
    caught by .catch() and swallowed, and the box stayed empty with no
    explanation. So every id is mapped to t0, t1, ... and the real name is
    kept as the visible label, where any character is fine.

    The label is not html-escaped here. The caller escapes the whole diagram
    once when it embeds it, and mermaid reads it back out of the DOM as text,
    so escaping twice would leave literal &amp; in the picture.
    """
    cls = {"success": "fill:#1f6f43,stroke:#3fb950,color:#e6edf3",
           "failed": "fill:#6e2222,stroke:#f85149,color:#e6edf3",
           "running": "fill:#6b4d12,stroke:#d29922,color:#e6edf3",
           "skipped": "fill:#21262d,stroke:#8b949e,color:#8b949e"}
    ids = {}
    for i, n in enumerate(g.get("nodes") or []):
        ids[n["id"]] = "t%d" % i

    lines = ["flowchart LR"]
    for n in g.get("nodes") or []:
        label = str(n["id"]).replace('"', "'")
        lines.append('  %s["%s"]' % (ids[n["id"]], label))
    for a, b in g.get("edges") or []:
        if a in ids and b in ids:
            lines.append("  %s --> %s" % (ids[a], ids[b]))
    for n in g.get("nodes") or []:
        st = cls.get(str(n.get("state")))
        if st:
            lines.append("  style %s %s" % (ids[n["id"]], st))
    return "\n".join(lines)


def render(query=None):
    """The page. ?dag=<id> adds that DAG's task graph on top."""
    q = query or {}
    selected = _one(q, "dag")
    data = build(selected or None)
    if data.get("error"):
        return ("<!doctype html><meta charset=utf-8><body style='font:14px system-ui;"
                "padding:30px'><h1>dagmap</h1><p style='color:#f85149'>%s</p>"
                % esc(data["error"]))

    z = data["clocks"]["zones"]
    clocks_html = "".join(
        '<div class="clock"><div class="tz">%s</div><div class="t">%s</div>'
        '<div class="d">%s &middot; %s</div></div>'
        % (esc(c["label"]), esc(c["time"]), esc(c["date"]), esc(c["note"]))
        for c in z)

    graph_html = ""
    g = data.get("selected") or {}
    if g.get("nodes"):
        nodes = "".join(
            '<div class="node %s"><div class="n">%s%s</div><div class="d">%s</div></div>'
            % (STATE_CLASS.get(str(n.get("state")), "mute"), esc(n["id"]),
               _pill(n.get("state")), esc(n.get("doc") or "-"))
            for n in g["nodes"])
        live = g.get("live") or {}
        graph_html = (
            '<div class="graph"><div class="mmd" id="mermaid-src">%s</div>'
            '<div class="grid">%s</div>'
            '<div class="bars">dag <b>%s</b> &middot; file %s &middot; last run %s%s %s'
            ' &middot; %d tasks, %d edges</div>'
            '<div class="legend">Node colour is the state of that task in the last run.'
            ' <span id="mermaid-err"></span></div></div>'
            % (esc(_mermaid(g)), nodes, esc(g["dag_id"]), esc(g["file"]),
               _pill(live.get("state")), esc(live.get("run_id") or ""),
               esc(str(live.get("duration") if live.get("duration") is not None else "")),
               len(g["nodes"]), len(g["edges"])))
    elif selected:
        # Asking for a dag that is not in these folders used to land on the
        # file list with nothing to say so, which is indistinguishable from a
        # broken link. Say it instead.
        graph_html = (
            '<div class="card err"><h2>%s</h2><div class="doc">No dag with that id in '
            '%s. <a class="link" href="/dagmap">Back to the file list</a>.</div></div>'
            % (esc(selected), esc(" / ".join(FOLDERS))))

    cards = []
    for f in data["files"]:
        if f.get("error") and not f["files"]:
            continue
        tags = ""
        if f.get("error"):
            tags = '<div class="meta"><span class="pill bad">%s</span></div>' % esc(f["error"])
        dags_html = ""
        for d in f["dags"]:
            live = data["live"].get(d["dag_id"]) or {}
            sched = d.get("schedule")
            sched = "none (manual)" if sched in (None, "") else str(sched)
            dags_html += (
                '<div class="meta"><a class="link" href="/dagmap?dag=%s">%s</a>'
                ' <span>schedule %s</span><span>max_active_runs %s</span>'
                '<span>%s</span>%s</div>%s'
                % (urllib.parse.quote(d["dag_id"]), _pill(live.get("state")),
                   esc(sched), esc(str(d.get("max_active_runs"))),
                   esc(d.get("dag_id")), "",
                   ('<div class="doc">%s</div>' % esc(d["doc"])) if d.get("doc") else ""))
        cards.append(
            '<div class="card"><h2><a href="/winfiles?name=%s&amp;folder=%s">%s</a></h2>'
            '<div class="meta"><span>%s</span><span>%d tasks</span>'
            '<span>folder %s</span></div>%s'
            '<div class="doc">%s</div>%s</div>'
            % (urllib.parse.quote(f["name"]), urllib.parse.quote(f["folder"]),
               esc(f["name"]), esc(f["folder"]), len(f["tasks"]),
               esc(f["folder"]), tags, esc(f["doc"] or "(no module docstring)"),
               dags_html))

    return (
        '<!doctype html><html lang=en-TH-TH-TH-TH-TH><head><meta charset=utf-8>'
        '<meta name=viewport content="width=device-width,initial-scale=1">'
        '<meta name=color-scheme content="dark light">'
        '<link rel="stylesheet" href="/fonts/thai.css">'
        '<title>dagmap - what each airflow file does</title>'
        '<style>%s</style>'
        '<script src="/fonts/thai-text.js" defer></script></head><body>'
        '<header><h1>dagmap</h1>'
        '<p class="sub">%d files &middot; %d DAGs &middot; %d tasks, parsed from the '
        'files themselves &middot; <a class="link" href="/airflow">/airflow</a> &middot; '
        '<a class="link" href="/winfiles">/winfiles</a></p></header>'
        '<main><div class="clocks">%s</div>%s%s</main>'
        '<script src="/vendor/mermaid.min.js"></script>'
        '<script>var s=document.getElementById("mermaid-src");'
        'if(s&&window.mermaid){mermaid.initialize({startOnLoad:false,theme:"dark",'
        'securityLevel:"strict"});'
        'mermaid.run({nodes:[{id:"mermaid-src"}]}).catch(function(e){var t='
        'document.getElementById("mermaid-err");if(t)t.textContent='
        '" &middot; mermaid refused the diagram: "+String((e&&e.message)||e);});}</script>'
        '</body></html>'
        % (CSS, data["counts"]["files"], data["counts"]["dags"],
           data["counts"]["tasks"], clocks_html, graph_html, "".join(cards)))


def register(routes, json_routes, post_only=None):
    routes["/dagmap"] = render
    json_routes["/dagmap.json"] = status


def status(query=None):
    """The same data as JSON, for anything that wants to read it instead."""
    return build(_one(query or {}, "dag") or None)


if __name__ == "__main__":
    import json
    print(json.dumps(build(), ensure_ascii=False, indent=2)[:4000])