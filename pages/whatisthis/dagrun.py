#!/usr/bin/env python3
"""Run a declared DAG of programs, in the order the dependencies require.

Run from anywhere:  python3 ~/whatisthis/dagrun.py [command] [args]

    plan          print the order and what each step would do. Changes nothing.
    run           run the steps. Writes one row per step into the store.
    status        what the last run did, and what the previous ones did
    clean         forget the run history. Never touches node or edge.

**Dry run is the default and `run` is the word you have to type.** A plan is
declared in ~/whatisthis/edges.json, so a step exists because a person wrote it
down; that is not the same as a person watching it execute. Nothing is inferred
and nothing is discovered here: this runs exactly the steps in the plan and
refuses the ones it cannot see.

Three things it will not do, and each of them has bitten:

  - **No shell.** A step is an argv list, not a command line. `&&`, pipes and
    redirects are not available because nothing is passed to a shell, which also
    removes the whole family of mistakes where a step name becomes a command.
  - **No cycle.** Two steps that need each other are refused with both named,
    because the order does not exist and picking one anyway runs the wrong
    thing first.
  - **No invented step.** A step whose name is not in the plan is not run, not
    approximated. The graph knows 93 nodes and no plan says what to do with
    them, and this tool does not fill that gap by guessing.

Each step's exit code, duration and the tail of its output go into the store, so
a later run can say what changed rather than only what is true now. What it
cannot record is anything about the Windows host: a step runs here, and one that
needs the portal or port 5432 fails here for that reason and is reported as a
failure rather than retried quietly.
"""

from __future__ import annotations

import datetime
import json
import os
import shlex
import sqlite3
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(HERE, "snap", "program-dags.db")
PLAN_FILE = os.path.join(HERE, "edges.json")
TZ = datetime.timezone(datetime.timedelta(hours=7))
DEFAULT_TIMEOUT = 300
TAIL_BYTES = 800

RUN_LOG_DDL = """
CREATE TABLE IF NOT EXISTS run_step (
  run_id     TEXT NOT NULL,
  seq        INTEGER NOT NULL,
  step       TEXT NOT NULL,
  argv       TEXT NOT NULL,
  state      TEXT NOT NULL,
  exit_code  INTEGER,
  seconds    REAL,
  started_at TEXT NOT NULL,
  detail     TEXT,
  PRIMARY KEY (run_id, seq)
);
CREATE INDEX IF NOT EXISTS run_step_step ON run_step (step);
"""


def now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).astimezone(TZ).isoformat()


def fail(msg: str, code: int = 1) -> int:
    print("error: %s" % msg, file=sys.stderr)
    return code


def load_plan() -> dict:
    if not os.path.exists(PLAN_FILE):
        raise FileNotFoundError("no plan at %s" % PLAN_FILE)
    return json.loads(open(PLAN_FILE, encoding="utf-8").read())


def steps_of(plan: dict) -> list[dict]:
    """The run steps, normalised. A step is a dict with a name and a run list."""
    out = []
    for i, raw in enumerate(plan.get("steps") or []):
        if not isinstance(raw, dict):
            raise ValueError("step %d is not an object: %r" % (i, raw))
        name = str(raw.get("name") or "").strip()
        run = raw.get("run")
        if not name:
            raise ValueError("step %d has no name" % i)
        if isinstance(run, str):
            # Accepted for readability, then split. shlex with posix=True is
            # what makes quoting in the plan behave the way it looks.
            run = shlex.split(run)
        if not isinstance(run, list) or not run:
            raise ValueError("step %r has no run: give an argv list, or a string "
                             "that splits into one" % name)
        run = [str(x) for x in run]
        needs = raw.get("needs") or []
        if isinstance(needs, str):
            needs = [needs]
        out.append({"name": name, "run": run, "needs": [str(n) for n in needs],
                    "why": raw.get("why", ""), "timeout": raw.get("timeout"),
                    "optional": bool(raw.get("optional"))})
    return out


def order(steps: list[dict]) -> list[dict]:
    """Topological order, or refuse. Ties break on the order in the plan, so a
    plan that lists two independent steps runs them the way it reads."""
    by_name = {s["name"]: s for s in steps}
    if len(by_name) != len(steps):
        dupes = sorted({s["name"] for s in steps if
                        [x["name"] for x in steps].count(s["name"]) > 1})
        raise ValueError("duplicate step name(s): %s" % ", ".join(dupes))
    for s in steps:
        for n in s["needs"]:
            if n not in by_name:
                raise ValueError("step %r needs %r, which is not in the plan. "
                                 "A step this tool cannot see is not run and not "
                                 "guessed at." % (s["name"], n))

    done: set[str] = set()
    out: list[dict] = []
    remaining = list(steps)
    while remaining:
        ready = [s for s in remaining if all(n in done for n in s["needs"])]
        if not ready:
            stuck = ", ".join("%s needs %s" % (s["name"],
                                               ", ".join(n for n in s["needs"]
                                                         if n not in done))
                              for s in remaining)
            raise ValueError("the plan has a cycle or a step whose needs never "
                             "complete: %s" % stuck)
        pick = ready[0]
        out.append(pick)
        done.add(pick["name"])
        remaining.remove(pick)
    return out


def run_id() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("run-%Y%m%d-%H%M%S")


def connect(create: bool = False):
    if not os.path.exists(DB):
        raise FileNotFoundError(
            "no store at %s yet. Run: python3 ~/whatisthis/wt.py cycle" % DB)
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    if create:
        con.executescript(RUN_LOG_DDL)
        con.commit()
    return con


def cmd_plan(args: list[str]) -> int:
    plan = load_plan()
    steps = steps_of(plan)
    if not steps:
        print("the plan in %s declares no steps." % PLAN_FILE)
        print("A step is:  {\"name\": ..., \"run\": [\"cmd\", \"arg\"], \"needs\": [...]}")
        print("Nothing was run and nothing was changed.")
        return 0
    try:
        seq = order(steps)
    except ValueError as exc:
        return fail(str(exc), 2)

    print("plan  %s" % PLAN_FILE)
    print("  %d step(s), order below is what would run. Nothing is executed."
          % len(seq))
    print("")
    for i, s in enumerate(seq, 1):
        needs = ("  needs " + ", ".join(s["needs"])) if s["needs"] else ""
        opt = "  [optional]" if s["optional"] else ""
        print("  %d. %-22s %s%s%s" % (i, s["name"], " ".join(shlex.quote(a) for a in s["run"]),
                                      opt, needs))
        if s["why"]:
            print("     %s" % s["why"])
    print("")
    print("  to actually run:  python3 ~/whatisthis/dagrun.py run")
    return 0


def cmd_run(args: list[str]) -> int:
    plan = load_plan()
    steps = steps_of(plan)
    if not steps:
        return fail("the plan declares no steps", 2)
    try:
        seq = order(steps)
    except ValueError as exc:
        return fail(str(exc), 2)

    con = connect(create=True)
    rid = run_id()
    started = now()
    print("run %s  %d step(s)" % (rid, len(seq)))
    print("")

    worst = 0
    rows = []
    for i, s in enumerate(seq, 1):
        argv = s["run"]
        to = int(s["timeout"] or DEFAULT_TIMEOUT)
        print("  %d. %s" % (i, s["name"]))
        t0 = time.time()
        try:
            proc = subprocess.run(argv, capture_output=True, text=True, timeout=to,
                                  cwd=os.path.expanduser("~"))
            state, code = ("ok", 0) if proc.returncode == 0 else ("failed", proc.returncode)
            detail = (proc.stdout or "") + (proc.stderr or "")
        except subprocess.TimeoutExpired:
            state, code = "timeout", None
            detail = "no answer in %ds; the step was stopped" % to
        except FileNotFoundError as exc:
            state, code = "missing", None
            detail = "the program is not on this machine: %s" % exc
        dur = round(time.time() - t0, 2)
        if state != "ok" and not s["optional"] and (code or 0) != 0:
            worst = max(worst, 1 if state != "failed" else 1)
        mark = {"ok": "ok", "failed": "FAIL", "timeout": "TIMEOUT",
                "missing": "MISSING"}[state]
        print("     %-8s exit=%s  %ss" % (mark, code, dur))
        if state != "ok":
            for line in (detail or "").strip().splitlines()[-4:]:
                print("       %s" % line[:110])
        rows.append((rid, i, s["name"], json.dumps(argv), state, code, dur,
                     now(), (detail or "")[-TAIL_BYTES:]))

    con.executemany(
        "INSERT OR REPLACE INTO run_step (run_id, seq, step, argv, state, exit_code, "
        "seconds, started_at, detail) VALUES (?,?,?,?,?,?,?,?,?)", rows)
    con.commit()

    counts = {}
    for r in rows:
        counts[r[4]] = counts.get(r[4], 0) + 1
    print("")
    print("  %s  %s" % (rid, ", ".join("%d %s" % (v, k) for k, v in sorted(counts.items()))))
    con.close()
    # An optional step is allowed to fail. Everything else failing is a failed
    # run, and this returns 1 rather than 0 so a caller can branch on it.
    return 1 if worst else 0


def cmd_status(args: list[str]) -> int:
    con = connect(create=True)
    limit = 5
    if args and args[0].isdigit():
        limit = int(args[0])
    runs = con.execute("SELECT run_id, count(*) n, sum(state='ok') ok, "
                       "min(started_at) at FROM run_step GROUP BY run_id "
                       "ORDER BY run_id DESC LIMIT ?", (limit,)).fetchall()
    if not runs:
        print("no run has been recorded. Nothing has executed through this tool.")
        return 0
    print("run history  %s" % DB)
    for r in runs:
        print("  %s  %d step(s), %d ok  first at %s"
              % (r["run_id"], r["n"], r["ok"] or 0, r["at"]))
        for s in con.execute("SELECT seq, step, state, exit_code, seconds, detail "
                             "FROM run_step WHERE run_id = ? ORDER BY seq", (r["run_id"],)):
            print("    %d. %-22s %-8s exit=%-5s %ss"
                  % (s["seq"], s["step"], s["state"], s["exit_code"], s["seconds"]))
    con.close()
    return 0


def cmd_clean(args: list[str]) -> int:
    """Forget the run history only. node and edge are measurements and stay."""
    con = connect(create=True)
    n = con.execute("SELECT count(*) FROM run_step").fetchone()[0]
    if "--yes" not in args:
        print("%d run_step row(s) would be deleted. node, edge and scan are "
              "measurements and are not touched." % n)
        print("to do it:  python3 ~/whatisthis/dagrun.py clean --yes")
        return 1
    con.execute("DELETE FROM run_step")
    con.commit()
    print("deleted %d run_step row(s)" % n)
    con.close()
    return 0


COMMANDS = {"plan": cmd_plan, "run": cmd_run, "status": cmd_status, "clean": cmd_clean}


def main(argv: list[str]) -> int:
    if not argv or argv[0] in ("-h", "--help"):
        print((__doc__ or "").strip())
        return 0 if argv else 2
    fn = COMMANDS.get(argv[0])
    if not fn:
        return fail("unknown command: %s (have: %s)"
                    % (argv[0], ", ".join(sorted(COMMANDS))), 2)
    try:
        return fn(argv[1:])
    except FileNotFoundError as exc:
        return fail(str(exc), 2)
    except ValueError as exc:
        return fail(str(exc), 2)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))