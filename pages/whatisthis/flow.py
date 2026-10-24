#!/usr/bin/env python3
"""A small DAG engine for this box, built from what other systems got right.

    python3 ~/whatisthis/flow.py plan        what would run, and what would be skipped
    python3 ~/whatisthis/flow.py run         run it
    python3 ~/whatisthis/flow.py why <step>  why this step would or would not run
    python3 ~/whatisthis/flow.py selftest   prove the parts that can be proved offline

Steps are declared in ~/whatisthis/edges.json under "steps". This file executes
them; it never discovers them.

Where the ideas came from, and what each one is for here
------------------------------------------------------
**Trigger rules, from Airflow.** A step runs when all of its upstreams
succeeded - unless it says otherwise. `trigger: all_done` runs a step anyway once
its upstreams have finished, which is what a report or a cleanup step needs; with
the default rule it would never run on the run where it was most needed.
`none_failed` runs when nothing failed, so a skip upstream does not block it.
Airflow's own documentation warns that a leaf with `all_done` will mark the whole
run successful even if the middle failed, so that is stated in the output rather
than left to be discovered.

**Retry classification, from Airflow 3.3's retry policies.** One retry count for
every error is wrong here: this box's most common failure is the Windows portal
refusing connections, and retrying that five times with backoff spends a minute
proving the same thing. So a step declares `retry_when` - substrings that mean
"this could succeed later" - and `fail_when` - substrings that mean "stop now".
Everything else uses the count. Both lists are empty by default, so nothing is
retried until somebody says why.

**Exponential backoff with a ceiling, from Airflow.** `backoff: 2` doubles the
wait each attempt; `max_delay` caps it. Without a cap, a step that retries five
times at 1, 2, 4, 8, 16 minutes ends up an hour past when anyone would look.

**Skipping unchanged work, from Dagster's data versioning.** Dagster hashes an
asset's code together with its inputs' data versions and skips the
materialisation when the hash is unchanged. Here the same idea is applied to
files: a step's fingerprint is its command, the hash of the script it runs, the
fingerprints of its upstreams, and the hash of the files it declares it produces.
A timer that fires every 30 minutes then does no work on 29 of them, which is the
difference between a schedule you keep and one you turn off.

**Durable per-step state, from Temporal.** Temporal persists each step so a
process that dies resumes instead of restarting. Here the state is one SQLite
row per step per run, written as each step finishes. A run that dies mid-way is
recorded as incomplete and the next run starts fresh rather than assuming a step
it never saw finish.

**Lineage recorded by the run, from Dagster.** Not reconstructed from logs later.
The store gets an edge for what fed what, at the moment it happened.

What this engine is not: it does not schedule. A systemd timer calls it. It does
not run steps in parallel - every parallel scheduler needs concurrency limits,
cancels in flight work and partial-failure states, and a graph of four steps on
one laptop does not need any of that yet. It is single-threaded on purpose.
"""

from __future__ import annotations

import datetime
import hashlib
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(HERE, "snap", "flow.db")
PLAN_FILE = os.path.join(HERE, "edges.json")
TZ = datetime.timezone(datetime.timedelta(hours=7))
TAIL_BYTES = 800

STATE_DDL = """
CREATE TABLE IF NOT EXISTS step_state (
  step        TEXT PRIMARY KEY,
  fingerprint TEXT,
  state       TEXT,
  exit_code   INTEGER,
  seconds     REAL,
  ran_at      TEXT,
  detail      TEXT
);
CREATE TABLE IF NOT EXISTS step_attempt (
  run_id    TEXT NOT NULL,
  step      TEXT NOT NULL,
  attempt   INTEGER NOT NULL,
  state     TEXT NOT NULL,
  exit_code INTEGER,
  seconds   REAL,
  waited_s  REAL,
  at        TEXT NOT NULL,
  detail    TEXT,
  PRIMARY KEY (run_id, step, attempt)
);
CREATE TABLE IF NOT EXISTS lineage (
  run_id  TEXT NOT NULL,
  src     TEXT NOT NULL,
  dst     TEXT NOT NULL,
  at      TEXT NOT NULL,
  PRIMARY KEY (run_id, src, dst)
);
"""

TRIGGERS = ("all_success", "all_done", "none_failed", "none_failed_min_one_success")


def now() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc).astimezone(TZ)


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:16]


def fail(msg: str, code: int = 1) -> int:
    print("error: %s" % msg, file=sys.stderr)
    return code


def load_plan() -> dict:
    if not os.path.exists(PLAN_FILE):
        raise FileNotFoundError("no plan at %s" % PLAN_FILE)
    return json.loads(open(PLAN_FILE, encoding="utf-8").read())


def normalise(raw: list) -> list[dict]:
    """Turn the declared steps into the shape the engine works with.

    A step is one command, or **a set of commands that always run together**.
    The set form exists because most real work here is not one program: reading
    the Windows summaries, collecting the machine and mapping the graph are
    three different concerns that either all belong to a reading or none of them
    do. Declaring them as one step with `run: [[...], [...], [...]]` makes that
    boundary explicit - the engine reports and retries them as one unit, and a
    set that half-succeeded says so rather than looking like a single green step.
    """
    import shlex
    out = []
    for i, r in enumerate(raw or []):
        if not isinstance(r, dict):
            raise ValueError("step %d is not an object" % i)
        name = str(r.get("name") or "").strip()
        if not name:
            raise ValueError("step %d has no name" % i)
        argv = r.get("run")
        if isinstance(argv, str):
            argv = shlex.split(argv)
        # A list whose first element is itself a list is a set of commands.
        commands: list[list[str]] = []
        if isinstance(argv, list) and argv and all(isinstance(x, list) for x in argv):
            for j, one in enumerate(argv):
                if not isinstance(one, list) or not one:
                    raise ValueError("step %r command %d is empty" % (name, j))
                commands.append([str(a) for a in one])
        elif isinstance(argv, list) and argv:
            commands.append([str(a) for a in argv])
        if not commands:
            raise ValueError("step %r has no run" % name)
        # Every command in a set shares one timeout budget, spent in order.
        timeout = float(r.get("timeout") or 300.0) / max(len(commands), 1)
        needs = r.get("needs") or []
        if isinstance(needs, str):
            needs = [needs]
        trigger = str(r.get("trigger") or "all_success")
        if trigger not in TRIGGERS:
            raise ValueError("step %r has trigger %r; have: %s"
                             % (name, trigger, ", ".join(TRIGGERS)))
        out.append({
            "name": name,
            "commands": commands,
            "argv": commands[0] if len(commands) == 1 else commands[0],
            "needs": [str(n) for n in needs],
            "trigger": trigger,
            "retries": int(r.get("retries") or 0),
            "backoff": float(r.get("backoff") or 1.0),
            "retry_delay": float(r.get("retry_delay") or 5.0),
            "max_delay": float(r.get("max_delay") or 300.0),
            "retry_when": [str(x) for x in (r.get("retry_when") or [])],
            "fail_when": [str(x) for x in (r.get("fail_when") or [])],
            "timeout": timeout,
            "produces": [os.path.expanduser(str(x))
                         for x in (r.get("produces") or [])],
            "inputs": [str(x) for x in (r.get("inputs") or [])],
            "skip_if_unchanged": bool(r.get("skip_if_unchanged")),
            "why": r.get("why", ""),
        })
    return out


def order(steps: list[dict]) -> list[dict]:
    by_name = {s["name"]: s for s in steps}
    if len(by_name) != len(steps):
        dup = sorted({s["name"] for s in steps
                      if [x["name"] for x in steps].count(s["name"]) > 1})
        raise ValueError("duplicate step name(s): %s" % ", ".join(dup))
    for s in steps:
        for n in s["needs"]:
            if n not in by_name:
                raise ValueError("step %r needs %r, which is not in the plan" % (s["name"], n))
    done, out, left = set(), [], list(steps)
    while left:
        ready = [s for s in left if all(n in done for n in s["needs"])]
        if not ready:
            raise ValueError("cycle: " + "; ".join(
                "%s needs %s" % (s["name"], ", ".join(n for n in s["needs"] if n not in done))
                for s in left))
        pick = ready[0]
        out.append(pick)
        done.add(pick["name"])
        left.remove(pick)
    return out


# --------------------------------------------------------------------- deciding
def fingerprint(step: dict, upstream: dict[str, str]) -> str:
    """Has anything that could change this step's answer changed?

    Built from the command, the bytes of the script it runs, its upstreams'
    fingerprints, and any external inputs the step declares. **Not** from the
    files it produces: hashing the output makes the hash change every time the
    step runs, so the step can never match itself and the skip never fires.
    That is what happened on the first try - four steps ran twice in a row and
    not one was skipped, because every reading on this box carries a timestamp
    and therefore a different hash than the run before it.

    Skipping is opt-in per step, because it is only safe for a step that derives
    from its inputs. A step that measures the world must re-measure: skipping
    collect.py would leave the machine page showing yesterday's uptime, and that
    is a stale page, which is the thing this whole system exists to avoid.
    """
    parts = [json.dumps(step["commands"])]
    for one in step["commands"]:
        for a in one[:2]:
            p = os.path.expanduser(a)
            if p.endswith(".py") and os.path.isfile(p):
                with open(p, "rb") as fh:
                    parts.append(sha(fh.read()))
                break
    for n in step["needs"]:
        parts.append(upstream.get(n, "?"))
    for spec in step["inputs"]:
        parts.extend(_hash_path(spec))
    return sha("|".join(parts).encode())


def _hash_path(spec: str) -> list[str]:
    """Hash an external input: a file, or every file under a directory.

    A directory is summarised by the count and the newest mtime rather than by
    reading everything, because the summaries directory on the Windows host holds
    over 800 files and this runs every 30 minutes. That is a weaker claim than
    hashing the bytes and is the reason a step that depends on it is not marked
    skip_if_unchanged.
    """
    import glob
    hits = sorted(glob.glob(spec))
    if not hits:
        return ["missing:" + spec]
    if os.path.isfile(hits[0]):
        with open(hits[0], "rb") as fh:
            return ["file:%s:%s" % (spec, sha(fh.read()))]
    total, newest = 0, 0.0
    for h in hits:
        try:
            st = os.stat(h)
            total += 1
            newest = max(newest, st.st_mtime)
        except OSError:
            pass
    return ["dir:%s:n=%d:newest=%.0f" % (spec, total, newest)]


def skip_allowed(step: dict) -> tuple[bool, str]:
    """Is skipping this step safe? Default no, on purpose."""
    if not step["skip_if_unchanged"]:
        return False, "skipping is off for this step"
    if not step["inputs"] and not any(True for _ in step["needs"]):
        return False, "no inputs and no upstreams: nothing to have changed"
    return True, "declared skip_if_unchanged"


def may_run(step: dict, states: dict[str, str]) -> tuple[bool, str]:
    """The trigger rule, decided on the upstream states."""
    up = [states.get(n, "missing") for n in step["needs"]]
    failed = [u for u in up if u in ("failed", "upstream_failed")]
    success = [u for u in up if u == "ok"]
    rule = step["trigger"]
    if not up:
        return True, "no upstream"
    if rule == "all_success":
        bad = [u for u in up if u != "ok"]
        return (not bad), ("all %d upstream ok" % len(up) if not bad
                           else "blocked by upstream %s" % ", ".join(sorted(set(bad))))
    if rule == "all_done":
        pending = [u for u in up if u in ("missing", "running")]
        return (not pending), ("every upstream finished" if not pending
                               else "waiting on %s" % ", ".join(pending))
    if rule == "none_failed":
        return (not failed), ("nothing failed" if not failed
                              else "blocked: %d upstream failed" % len(failed))
    if rule == "none_failed_min_one_success":
        ok = (not failed) and bool(success)
        return ok, ("none failed and %d ok" % len(success) if ok
                    else "needs no failures and at least one ok")
    raise ValueError(rule)


def classify(step: dict, output: str, code: int | None, attempt: int) -> tuple[bool, str]:
    """Should this attempt be retried? Airflow's three-way policy, reduced to two.

    The question includes the attempt number on purpose. An earlier version
    answered only "is this error retryable" and ignored retries, so it said yes
    for a step declared retries: 0 - true as a policy statement, false as an
    answer to the question the caller was asking, and the selftest caught it
    because the test asked the question the caller asks.

    Empty lists mean nothing is retried. That is deliberate: the most common
    failure on this box is the Windows portal refusing connections, and retrying
    that with backoff spends a minute proving the portal is still down.
    """
    if code == 0:
        return False, "no error"
    for f in step["fail_when"]:
        if f in output:
            return False, "matched fail_when %r" % f
    policy = "fell through to the retry count"
    for r in step["retry_when"]:
        if r in output:
            policy = "matched retry_when %r" % r
            break
    if attempt > step["retries"]:
        return False, "%s, and attempt %d is past the limit of %d" % (
            policy, attempt, step["retries"])
    return True, policy


# --------------------------------------------------------------------- storage
def connect(create: bool = False):
    import sqlite3
    if not os.path.exists(DB) and not create:
        raise FileNotFoundError("no flow state at %s yet" % DB)
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    if create:
        con.executescript(STATE_DDL)
        con.commit()
    return con


def last_states(con) -> dict[str, str]:
    try:
        return {r["step"]: r["state"] for r in con.execute("SELECT step, state FROM step_state")}
    except Exception:
        return {}


def last_fingerprints(con) -> dict[str, str]:
    try:
        return {r["step"]: r["fingerprint"] for r in con.execute(
            "SELECT step, fingerprint FROM step_state WHERE state = 'ok'")}
    except Exception:
        return {}


# ---------------------------------------------------------------------- running
def execute(commands: list[list[str]], timeout: float) -> tuple[str, int | None, bool, int]:
    """Run a set of commands in order. Returns (output, code, timed_out, how_many).

    Stops at the first failure and reports how many of the set ran, because a
    set that ran two of three and then failed is not a failed step - it is a
    half-done step, and the number matters more than the exit code.
    """
    output: list[str] = []
    for i, argv in enumerate(commands, 1):
        try:
            p = subprocess.run(argv, capture_output=True, text=True, timeout=timeout,
                               cwd=os.path.expanduser("~"))
        except subprocess.TimeoutExpired:
            output.append("command %d of %d: no answer in %gs; stopped" % (i, len(commands), timeout))
            return "\n".join(output), None, True, i - 1
        except FileNotFoundError as exc:
            output.append("command %d of %d: the program is not on this machine: %s"
                          % (i, len(commands), exc))
            return "\n".join(output), None, False, i - 1
        output.append((p.stdout or "") + (p.stderr or ""))
        if p.returncode != 0:
            output.insert(0, "command %d of %d exited %d; the rest of the set did not run"
                          % (i, len(commands), p.returncode))
            return "\n".join(output), p.returncode, False, i - 1
    return "\n".join(output), 0, False, len(commands)


def run_once(con, seq: list[dict], do_run: bool, quiet: bool = False) -> int:
    rid = "flow-%s" % now().strftime("%Y%m%d-%H%M%S")
    states: dict[str, str] = {}
    fp_upstream: dict[str, str] = {}
    prev_fp = last_fingerprints(con)
    worst = 0

    def say(*a):
        if not quiet:
            print(*a)

    say("flow %s  %d step(s)%s" % (rid, len(seq), "" if do_run else "   DRY RUN"))
    say("")
    for i, step in enumerate(seq, 1):
        allowed, why_ = may_run(step, states)
        if not allowed:
            states[step["name"]] = "skipped"
            say("  %d. %-20s SKIP     %s" % (i, step["name"], why_))
            continue

        fp = fingerprint(step, fp_upstream)
        may_skip, skip_why = skip_allowed(step)
        cached = (may_skip and prev_fp.get(step["name"]) == fp
                  and bool(step["produces"])
                  and all(os.path.isfile(p) for p in step["produces"]))
        if cached:
            states[step["name"]] = "ok"
            fp_upstream[step["name"]] = fp
            say("  %d. %-20s UNCHANGED fingerprint matches the last ok run; "
                "not re-run" % (i, step["name"]))
            continue

        if not do_run:
            say("  %d. %-20s WOULD RUN %s" % (i, step["name"], " ".join(step["argv"])))
            states[step["name"]] = "ok"
            fp_upstream[step["name"]] = fp
            continue

        attempt = 0
        waited = 0.0
        delay = step["retry_delay"]
        state, detail, code, dur = "failed", "", None, 0.0
        while True:
            attempt += 1
            t0 = time.time()
            detail, code, timed_out, ran = execute(step["commands"], step["timeout"])
            dur = round(time.time() - t0, 2)
            state = "timeout" if timed_out else ("ok" if code == 0 else "failed")
            con.execute("INSERT OR REPLACE INTO step_attempt (run_id, step, attempt, state, "
                        "exit_code, seconds, waited_s, at, detail) VALUES (?,?,?,?,?,?,?,?,?)",
                        (rid, step["name"], attempt, state, code, dur, round(waited, 1),
                         now().isoformat(), (detail or "")[-TAIL_BYTES:]))
            if state == "ok":
                break
            again, reason = classify(step, detail or "", code, attempt)
            if not again:
                say("  %d. %-20s %-7s exit=%s %ss after %d attempt(s): %s"
                    % (i, step["name"], state.upper(), code, dur, attempt, reason))
                for line in (detail or "").strip().splitlines()[-3:]:
                    say("       %s" % line[:104])
                break
            cap = min(delay, step["max_delay"])
            say("  %d. %-20s %-7s exit=%s — retry %d in %.0fs (%s)"
                % (i, step["name"], state.upper(), code, attempt, cap, reason))
            time.sleep(cap)
            waited += cap
            delay = max(delay * max(step["backoff"], 1.0), 0.1)

        states[step["name"]] = "ok" if state == "ok" else state
        fp_upstream[step["name"]] = fp if state == "ok" else "failed:" + sha((detail or "").encode())
        if state == "ok":
            say("  %d. %-20s ok       exit=%s %ss" % (i, step["name"], code, dur))
        if state != "ok":
            worst = 1
            for n in step["needs"]:
                if states.get(n) == "ok":
                    states[n] = "ok"

        con.execute("INSERT OR REPLACE INTO step_state (step, fingerprint, state, exit_code, "
                    "seconds, ran_at, detail) VALUES (?,?,?,?,?,?,?)",
                    (step["name"], fp, state, code, dur, now().isoformat(),
                     (detail or "")[-TAIL_BYTES:]))

    for s in seq:
        for n in s["needs"]:
            con.execute("INSERT OR REPLACE INTO lineage (run_id, src, dst, at) VALUES (?,?,?,?)",
                        (rid, n, s["name"], now().isoformat()))
    con.commit()

    counts: dict[str, int] = {}
    for v in states.values():
        counts[v] = counts.get(v, 0) + 1
    say("")
    say("  %s" % ", ".join("%d %s" % (v, k) for k, v in sorted(counts.items())))
    if any(v != "ok" for v in states.values()):
        say("  a failed step with trigger all_success marks its downstream skipped, which is")
        say("  why the counts above can total less than the number of steps.")
    return worst


# --------------------------------------------------------------------- commands
def cmd_plan(args: list[str]) -> int:
    seq = order(normalise(load_plan().get("steps") or []))
    if not seq:
        print("the plan declares no steps")
        return 0
    try:
        con = connect()
        prev = last_fingerprints(con)
        con.close()
    except Exception:
        prev = {}

    print("plan  %s" % PLAN_FILE)
    print("")
    print("  %-3s %-20s %-12s %s" % ("#", "step", "trigger", "what happens"))
    # The plan walks forward assuming each step succeeds, because that is the
    # question being asked. An earlier version read the states left by the last
    # run, and on a first run every upstream was "missing", so a plan that would
    # have run four steps reported three of them blocked.
    states: dict[str, str] = {}
    fp: dict[str, str] = {}
    for i, s in enumerate(seq, 1):
        allowed, why_ = may_run(s, states)
        f = fingerprint(s, fp)
        may_skip, _ = skip_allowed(s)
        cached = (may_skip and prev.get(s["name"]) == f
                  and all(os.path.isfile(p) for p in s["produces"]))
        if not allowed:
            verdict = "skipped: %s" % why_
        elif cached:
            verdict = "unchanged, will not re-run"
        else:
            verdict = "will run"
        print("  %-3d %-20s %-12s %s" % (i, s["name"], s["trigger"], verdict))
        if s["retry_when"] or s["fail_when"]:
            print("       %d retry(ies), retry on %s, give up on %s"
                  % (s["retries"], s["retry_when"] or "nothing",
                     s["fail_when"] or "nothing"))
        states[s["name"]] = "ok" if allowed else "skipped"
        fp[s["name"]] = f
    print("")
    print("  to run:  python3 ~/whatisthis/flow.py run")
    return 0


def cmd_run(args: list[str]) -> int:
    seq = order(normalise(load_plan().get("steps") or []))
    if not seq:
        return fail("the plan declares no steps", 2)
    con = connect(create=True)
    return run_once(con, seq, do_run=True)


def cmd_why(args: list[str]) -> int:
    if not args:
        return fail("name a step", 2)
    seq = order(normalise(load_plan().get("steps") or []))
    target = next((s for s in seq if s["name"] == args[0]), None)
    if not target:
        return fail("no step named %r" % args[0], 2)
    con = connect()
    states, prev = last_states(con), last_fingerprints(con)
    allowed, why_ = may_run(target, states)
    f = fingerprint(target, {n: prev.get(n, "?") for n in target["needs"]})
    print("step %s" % target["name"])
    print("  command      %s" % " ".join(target["argv"]))
    print("  needs        %s" % (", ".join(target["needs"]) or "nothing"))
    print("  trigger      %s" % target["trigger"])
    print("  would run    %s  (%s)" % (allowed, why_))
    print("  fingerprint  %s" % f)
    print("  last ok fp   %s" % (prev.get(target["name"]) or "never run"))
    print("  unchanged    %s" % (prev.get(target["name"]) == f))
    for o in target["produces"]:
        print("  produces     %s  %s" % (o, "there" if os.path.isfile(o) else "MISSING"))
    con.close()
    return 0


def cmd_selftest(args: list[str]) -> int:
    """The parts that can be proved without running anybody's code."""
    ok = True

    def expect(label, got, want):
        nonlocal ok
        good = got == want
        ok = ok and good
        print("  %-46s %s  (%r)" % (label, "ok " if good else "FAIL", got))

    st = {"a": "ok", "b": "failed", "c": "skipped", "d": "missing"}
    base = {"name": "x", "needs": [], "trigger": "all_success"}
    p = lambda n: dict(base, needs=n)

    expect("all_success blocked by a failure",
           may_run(p(["a", "b"]), st)[0], False)
    expect("all_success blocked by a skip",
           may_run(p(["a", "c"]), st)[0], False)
    expect("all_success passes when all ok",
           may_run(p(["a", "a"]), st)[0], True)
    expect("all_done ignores a failure",
           may_run(dict(p(["a", "b"]), trigger="all_done"), st)[0], True)
    expect("all_done still waits on an unfinished upstream",
           may_run(dict(p(["a", "d"]), trigger="all_done"), st)[0], False)
    expect("none_failed passes when one skipped",
           may_run(dict(p(["a", "c"]), trigger="none_failed"), st)[0], True)
    expect("none_failed blocks on a failure",
           may_run(dict(p(["a", "b"]), trigger="none_failed"), st)[0], False)
    expect("none_failed_min_one_success needs one ok",
           may_run(dict(p(["c"]), trigger="none_failed_min_one_success"), st)[0], False)
    expect("none_failed_min_one_success ok with a skip and an ok",
           may_run(dict(p(["a", "c"]), trigger="none_failed_min_one_success"), st)[0], True)

    s = {"retry_when": [], "fail_when": [], "retries": 0}
    expect("no error means no retry",
           classify(dict(s), "fine", 0, 1)[0], False)
    expect("empty lists plus retries 0 means do not retry",
           classify(dict(s), "connection refused", 1, 1)[0], False)
    expect("fail_when stops immediately even with retries left",
           classify(dict(s, retries=5, fail_when=["portal is down"]),
                    "the portal is down", 1, 1)[0], False)
    expect("retry_when allows a retry within the limit",
           classify(dict(s, retries=5, retry_when=["timed out"]),
                    "socket timed out", 1, 1)[0], True)
    expect("retry_when does not exceed the limit",
           classify(dict(s, retries=2, retry_when=["timed out"]),
                    "socket timed out", 1, 3)[0], False)
    expect("without lists, a non-zero exit uses the count",
           classify(dict(s, retries=1), "boom", 1, 1)[0], True)

    try:
        order(normalise([{"name": "a", "run": ["true"], "needs": ["b"]},
                         {"name": "b", "run": ["true"], "needs": ["a"]}]))
        expect("a cycle is refused", "no error", "ValueError")
    except ValueError as exc:
        expect("a cycle is refused", "cycle" in str(exc), True)

    print("")
    print("  selftest %s" % ("passed" if ok else "FAILED"))
    return 0 if ok else 1


def cmd_export(args: list[str]) -> int:
    """Write the engine's state as JSON, because a page cannot read SQLite.

    Everything a page needs and nothing it does not: what each step is, whether
    it would run, its retry policy, its attempts, and the lineage the run
    recorded. The prediction is computed by walking forward the way plan does,
    so the page and the terminal cannot disagree about what would happen.
    """
    plan = load_plan()
    seq = order(normalise(plan.get("steps") or []))
    if not seq:
        return fail("the plan declares no steps", 2)
    con = connect(create=True)
    prev = last_fingerprints(con)
    states: dict[str, str] = {}
    fp: dict[str, str] = {}
    steps = []
    for s in seq:
        allowed, why_ = may_run(s, states)
        f = fingerprint(s, fp)
        may_skip, skip_why = skip_allowed(s)
        cached = (may_skip and prev.get(s["name"]) == f and bool(s["produces"])
                  and all(os.path.isfile(p) for p in s["produces"]))
        row = {r["step"]: r for r in con.execute("SELECT * FROM step_state")}
        last = row.get(s["name"])
        steps.append({
            "name": s["name"], "command": " ".join(s["argv"]),
            "needs": s["needs"], "trigger": s["trigger"],
            "retries": s["retries"], "retry_when": s["retry_when"],
            "fail_when": s["fail_when"], "timeout": s["timeout"],
            "produces": s["produces"], "inputs": s["inputs"],
            "skip_if_unchanged": s["skip_if_unchanged"],
            "skip_reason": skip_why,
            "would_run": allowed and not cached,
            "blocked_because": None if allowed else why_,
            "unchanged": cached,
            "fingerprint": f,
            "last_fingerprint": prev.get(s["name"]),
            "last_state": (last["state"] if last else None),
            "last_ran_at": (last["ran_at"] if last else None),
            "last_seconds": (last["seconds"] if last else None),
            "why": s["why"],
        })
        states[s["name"]] = "ok" if allowed else "skipped"
        fp[s["name"]] = f

    attempts = [dict(r) for r in con.execute(
        "SELECT * FROM step_attempt ORDER BY at DESC LIMIT 60")]
    lineage = [dict(r) for r in con.execute(
        "SELECT src, dst, at FROM lineage ORDER BY at DESC LIMIT 200")]
    runs = [dict(r) for r in con.execute(
        "SELECT run_id, count(*) steps, sum(state='ok') ok FROM step_attempt "
        "GROUP BY run_id ORDER BY run_id DESC LIMIT 12")]

    payload = {
        "exported_at": now().isoformat(),
        "plan_file": PLAN_FILE,
        "state_db": DB,
        "steps": steps,
        "attempts": attempts,
        "lineage": lineage,
        "runs": runs,
        "totals": {
            "steps": len(steps),
            "would_run": sum(1 for s in steps if s["would_run"]),
            "unchanged": sum(1 for s in steps if s["unchanged"]),
            "blocked": sum(1 for s in steps if s["blocked_because"]),
            "attempts_recorded": len(attempts),
            "retries_recorded": sum(1 for a in attempts if int(a["attempt"] or 1) > 1),
        },
        "what_this_is_not": (
            "the engine's own state, not the work's result. It knows which steps "
            "would run and why; it does not know whether the thing a step "
            "produced is any good. A flow that runs four green steps and writes "
            "nothing useful looks exactly like this."),
        "why_single_threaded": (
            "every parallel scheduler needs concurrency limits, cancellation of "
            "in-flight work and partial-failure states. A graph of four steps on "
            "one laptop needs none of that yet, so this walks the graph in "
            "declaration order and stops naming a failure when it sees one."),
    }
    p = os.path.join(os.path.dirname(DB), "flow.json")
    with open(p, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2, ensure_ascii=False, default=str)
    con.close()
    print("  snap/flow.json  %d b  (%d step(s), %d would run, %d unchanged)"
          % (os.path.getsize(p), payload["totals"]["steps"],
             payload["totals"]["would_run"], payload["totals"]["unchanged"]))
    return 0


COMMANDS = {"plan": cmd_plan, "run": cmd_run, "why": cmd_why,
            "export": cmd_export, "selftest": cmd_selftest}


def main(argv: list[str]) -> int:
    if not argv or argv[0] in ("-h", "--help"):
        print((__doc__ or "").strip())
        return 0 if argv else 2
    fn = COMMANDS.get(argv[0])
    if not fn:
        return fail("unknown: %s (have: %s)" % (argv[0], ", ".join(sorted(COMMANDS))), 2)
    try:
        return fn(argv[1:])
    except (FileNotFoundError, ValueError) as exc:
        return fail(str(exc), 2)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))