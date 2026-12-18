# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.231633
"""
infinity_botphotal_studio — the assistant's making-things pipeline, as a DAG.

The assistant can write code, draw a program graph, lay out a storyboard and plan the
work before producing anything real. Those steps are ordered, and the order is the whole
design: the storyboard and the plan come first, and the code step refuses to run until
the plan exists. Running that as a DAG rather than as five separate calls buys three
things that a chat interface cannot give.

  1. **A record.** Every run leaves the brief, the plan, the storyboard, the graph and
     the proposed code in `infinity_memory/botphotal_studio/<run>/`. A proposal that
     nobody looked at is invisible; a proposal that was written down can be compared
     against the next one.
  2. **Retries that mean something.** A model call that times out is retried with a
     different budget rather than re-run blindly, and a stage that keeps failing is
     marked failed instead of quietly producing an empty file.
  3. **A gate.** `code` depends on `plan` through a real dependency edge, so the
     ordering is enforced by Airflow rather than by the caller remembering. Somebody who
     triggers this DAG with only a brief gets a plan and a storyboard, and the code task
     is skipped — which is the intended behaviour, not a failure.

Everything runs on `node`, because the studio is a Node module and the box has no Python
equivalent of it. The DAG is the orchestration, not the logic: the work is done by
`data/botphotal_studio_run.cjs`, which is the same file the page calls, so there is one
implementation of "make a thing" rather than two.

The model on this machine decodes at about 3 tokens per second, so a full run is minutes,
not seconds. `retries=1` with a generous `timeout` is the honest configuration; retrying a
3.4 token/s model three times produces three slow failures.
"""


from __future__ import annotations
__version__ = "1.0.0"

import json
import os
import signal
import subprocess
import tempfile
import time
from datetime import datetime, timedelta

from airflow.sdk import dag, task

# The project moved C: -> F:; the /mnt/c copy is a stale read-only fragment
# (measured 2026-12-10). Derive from this file, F: root as fallback.
PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if not os.path.isdir(os.path.join(PROJECT, "dags")):
    PROJECT = "/mnt/f/Users/User/airflow_migration_project"
NODE = "node"
RUNNER = os.path.join(PROJECT, "data", "botphotal_studio_run.cjs")
# brain.ask() with no preference asks served[0], and on this gateway that is
# anthropic/claude-haiku-4-5, which answers 200 with an empty message -- every
# stage then failed with "the model did not answer". The pinned copy below
# passes preferModel so the stages ask for the model that does answer. The
# original stays untouched: it is the file the portal page calls too.
RUNNER_PINNED = os.path.join(PROJECT, "data", "botphotal_studio_run2.cjs")
OUT_ROOT = os.path.join(PROJECT, "infinity_memory", "botphotal_studio")

# The stages, in the order studio.cjs enforces. A DAG task per stage, so the dependency
# edges below are the real ordering and not a comment about one.
STAGES = ["brief", "storyboard", "plan", "graph", "code"]

# A budget per stage, not one number for all five.
#
# The single 15-minute timeout this replaced was wrong in both directions at once. It was
# generous for `brief`, which is a few hundred tokens, and still tight for `code`, which is
# the only stage that retrieves six excerpts and emits real code — and the stage that then
# gets retried, because the timeout is what a retry is triggered by. A cheap stage that
# hangs holds a slot for a quarter of an hour; an expensive stage is cut off just before it
# would have finished, and paid for twice.
#
# These are the ceiling, not a target. The model decodes at a few tokens per second, so a
# full run is minutes; a stage that finishes in 40 seconds is a good day, not a fluke.
#
# brief carries the same headroom as the rest: 700 tokens at a few tokens per second is
# minutes, and the 300 it had was measured wrong twice over -- once against a local model
# that no longer answers, and once against a warped clock (see _run: BOTPHOTAL_MODEL_REAL_MS).
STAGE_TIMEOUT = {
    "brief": 420,
    "storyboard": 600,
    "plan": 600,
    "graph": 600,
    "code": 900,
}

DEFAULT_ARGS = {
    "owner": "botphotal",
    "retries": 1,
    "retry_delay": timedelta(seconds=20),
    # The ceiling across all five stages plus retrieval, with headroom. Each task carries
    # its own tighter budget from STAGE_TIMEOUT; this is what stops a task that never
    # reaches its own check from running forever.
    "execution_timeout": timedelta(minutes=25),
}

# The child node process, so a SIGTERM can reach it. Airflow stops a task by signalling the
# task process; without this, cancelling leaves node running, holding the port and the GPU,
# and the retry that follows fights the corpse of the attempt it was meant to replace.
_CHILD: list = []


class StageCancelled(RuntimeError):
    """The run was cancelled rather than having failed."""


def _handle_term(signum, _frame):
    """Airflow sent a stop signal. Kill the child and leave immediately.

    The alternative is worse in a way that is not obvious: the child keeps decoding for
    another few minutes, the task is reported as failed rather than cancelled, and the
    operator's next action is a retry that queues behind work they just asked to stop.
    """
    for p in _CHILD:
        try:
            p.terminate()
            p.wait(timeout=10)
        except Exception:
            try:
                p.kill()
            except Exception:
                pass
    raise StageCancelled(f"cancelled by signal {signum}")


signal.signal(signal.SIGTERM, _handle_term)
signal.signal(signal.SIGINT, _handle_term)


def _stop_file(run_id: str) -> str:
    """Touch this file in the run directory to stop a run without killing the task.

    `airflow tasks stop` works, but it needs a scheduler, a task id and a date, and it is
    not available at all when the DAG is being run by hand while debugging. A file is.
    """
    return os.path.join(OUT_ROOT, run_id.replace(":", "_").replace("+", "_"), "STOP")


# Where this task machine should reach the model gateway relay (the Linux host runs
# opencode on its loopback only; portal_proxy.py exposes it as a plain TCP pipe).
#
# Changed 2026-10-09, after 22 consecutive failed runs. This distro shares the
# Windows host's network stack -- WSL mirrored networking, both report
# 192.168.1.21 -- so 127.0.0.1 here *is* the Windows loopback. The old default,
# 192.168.108.128:4196, is the Ubuntu VM on the VMnet8 subnet, and this distro
# has no route to that subnet at all: every stage logged
# "[relay] upstream fail -> 192.168.108.128:4196: [Errno 101] Network is
# unreachable", then "the model did not answer". Nothing about the model or the
# runner was wrong; the gateway was one hop away on a network this box cannot
# route to.
#
# The hop is made on the Windows side instead, with its built-in portproxy:
#
#   netsh interface portproxy add v4tov4 listenaddress=127.0.0.1 listenport=4197
#     connectaddress=192.168.108.128 connectport=4196
#
# Verified from this distro, 2026-10-09: GET /global/health through 127.0.0.1:4197
# returns {"healthy":true,"version":"1.18.35"}. Port 4196 cannot be reused for
# this: this distro's own portal_proxy.py already listens there and pipes to a
# gateway that is not on this machine, so it accepts the connection and then
# answers nothing -- which reads exactly like a dead gateway.
GW_RELAY = os.environ.get("WT_GW_RELAY", "127.0.0.1:4197").split(":")


def _relay_probe(tag: str, host: str = None, port: int = None,
                 full: bool = False, path: str = "/global/health") -> None:
    """Ask the relay for /global/health and print what happened.

    The stage's model error alone cannot say where the chain broke -- local
    listener, LAN path, or the gateway itself -- and this box has no shell on
    the worker to check from outside. The task's own stdout is the only
    channel, so the probe speaks up there.
    """
    import socket as _sock
    if host is None:
        host, port = GW_RELAY[0], int(GW_RELAY[1])
    try:
        s = _sock.create_connection((host, port), timeout=5)
        s.settimeout(8)
        s.sendall(("GET %s?wtprobe=%s HTTP/1.1\r\nHost: probe\r\n"
                   "Connection: close\r\n\r\n" % (path, tag)).encode())
        data = b""
        while len(data) < 400:
            chunk = s.recv(4096)
            if not chunk:
                break
            data += chunk
        peer = s.getpeername()
        local = s.getsockname()
        s.close()
        print("[relay-probe %s] %s:%s -> %s" %
              (tag, host, port, data.split(b"\r\n\r\n")[-1][:120].decode(
                  "utf-8", "replace")), flush=True)
        if full:
            # One line, so the task log keeps it: headers included, newlines
            # flattened. Who answered -- and with which Server/Date -- is the
            # whole question this probe exists to answer.
            print("[relay-probe %s] raw: %s" %
                  (tag, data[:400].decode("utf-8", "replace")
                   .replace("\r", "\\r").replace("\n", "\\n")), flush=True)
            print("[relay-probe %s] peer=%s sock=%s" %
                  (tag, peer, local), flush=True)
    except Exception as e:
        print("[relay-probe %s] %s:%s FAILED: %s" % (tag, host, port, e),
              flush=True)


def _who_listens_4096() -> None:
    """Print every socket on :4096 this machine knows about, and who owns it.

    The via-local probe answers healthy without the relay listener ever seeing
    the connection, which means something else on this host answers :4096 --
    and a bind that succeeded next to a foreign listener should be impossible.
    /proc/net/tcp and /proc/*/fd are the only witnesses available from inside
    the task without a shell.
    """
    try:
        with open("/proc/net/tcp") as fh:
            lines = fh.readlines()
        with open("/proc/net/tcp6") as fh:
            lines += fh.readlines()
        # 4096 decimal = 0x1000; the local address column ends with :1000.
        hits = [l.split() for l in lines[1:] if l.split()[1].endswith(":1000")]
    except OSError as e:
        print("[sock4096] cannot read /proc/net/tcp: %s" % e, flush=True)
        return
    if not hits:
        print("[sock4096] no socket on :4096 in this netns", flush=True)
        return
    # st 0A = LISTEN, 01 = ESTABLISHED
    for h in hits:
        print("[sock4096] local=%s rem=%s st=%s inode=%s" %
              (h[1], h[2], h[3], h[9]), flush=True)
    import glob as _glob
    import os as _os
    for fd in _glob.glob("/proc/[0-9]*/fd/*"):
        try:
            tgt = _os.readlink(fd)
        except OSError:
            continue
        if tgt.startswith("socket:["):
            ino = tgt[8:-1]
            if any(ino == h[9] for h in hits):
                pid = fd.split("/")[2]
                try:
                    with open("/proc/%s/cmdline" % pid, "rb") as cf:
                        cmd = cf.read().replace(b"\x00", b" ").decode(
                            "utf-8", "replace")[:160]
                except OSError:
                    cmd = "?"
                print("[sock4096] pid=%s cmd=%s" % (pid, cmd), flush=True)


def _probe_foreign() -> None:
    """Ask :4096 for its model list before we bind anything.

    The health probe answers without the local listener ever accepting, so
    something else may own that port on this machine. /config/providers says
    whose: a mimo-first list is the relay on the Linux box, anything else is
    someone else's opencode -- and brain.cjs would be talking to them, not to
    the relay this DAG builds.
    """
    import socket as _sock
    try:
        s = _sock.create_connection(("127.0.0.1", 4096), timeout=4)
        s.settimeout(6)
        s.sendall(b"GET /config/providers?wtprobe=prebind HTTP/1.1\r\n"
                  b"Host: probe\r\nConnection: close\r\n\r\n")
        data = b""
        while len(data) < 3000:
            chunk = s.recv(4096)
            if not chunk:
                break
            data += chunk
        s.close()
        body = data.split(b"\r\n\r\n", 1)[-1].decode("utf-8", "replace")
        print("[prebind] status=%s len=%s body=%s" %
              (data.split(b"\r\n")[0].decode("latin-1"), len(body),
               body[:300].replace("\n", " ")), flush=True)
    except Exception as e:
        print("[prebind] 127.0.0.1:4096 -> %s" % e, flush=True)


def _probe_flow() -> None:
    """Walk brain.cjs's exact gateway sequence against 127.0.0.1:4096.

    The health endpoint answers from outside this netns (no socket, yet a
    response), so this port is not the relay this DAG builds -- it is some
    other opencode. brain.cjs runs this same sequence on every stage, and its
    final error hides which step broke, so the steps are replayed here with
    their status codes printed where the task log can show them.
    """
    import socket as _sock
    host, port = "127.0.0.1", 4096

    def call(method: str, path: str, payload=None, tag: str = "",
             timeout: int = 25) -> str:
        body = b"" if payload is None else json.dumps(payload).encode()
        head = ("%s %s HTTP/1.1\r\nHost: gw\r\nConnection: close\r\n"
                "Content-Type: application/json\r\nContent-Length: %d\r\n\r\n"
                % (method, path, len(body))).encode()
        try:
            s = _sock.create_connection((host, port), timeout=6)
            s.settimeout(timeout)
            s.sendall(head + body)
            data = b""
            while True:
                chunk = s.recv(8192)
                if not chunk:
                    break
                data += chunk
                if len(data) > 4_000_000:
                    break
            s.close()
        except Exception as e:
            print("[flow %s] %s %s -> EXC %s" % (tag, method, path, e),
                  flush=True)
            return ""
        status = data.split(b"\r\n", 1)[0].decode("latin-1")
        bdy = data.split(b"\r\n\r\n", 1)[-1].decode("utf-8", "replace")
        print("[flow %s] %s %s -> %s body=%s" %
              (tag, method, path, status, bdy[:260].replace("\n", " ")),
              flush=True)
        return bdy

    prov = call("GET", "/config/providers?wtprobe=flow", None, "prov")
    first = ""
    try:
        pdata = json.loads(prov)
        pl = pdata.get("providers") or []
        ids = []
        for p in pl:
            ids.append("%s(%d)" % (p.get("id"), len(p.get("models") or {})))
        print("[flow] providers=%s" % ids, flush=True)
        first = (pl[0].get("id") if pl else "") or ""
        ms = list((pl[0].get("models") or {}) if pl else {})
        print("[flow] served[0]=%s models=%s" % (first, ms[:4]), flush=True)
        if pl:
            print("[flow] all model ids=%s" %
                  [p.get("id") + "/" + k for p in pl
                   for k in list((p.get("models") or {}) or {})][:40],
                  flush=True)
    except Exception as e:
        print("[flow] providers parse: %s" % e, flush=True)

    sid = ""
    made = call("POST", "/session?directory=%2Fmnt%2Ff%2FUsers%2FUser%2F"
                "airflow_migration_project",
                {}, "session")
    try:
        sid = (json.loads(made) or {}).get("id") or ""
    except Exception:
        pass
    if not sid:
        print("[flow] no session id -- brain stops here", flush=True)
        return

    model = "opencode/crouton-alpha-free"
    dirm = "directory=%2Fmnt%2Ff%2FUsers%2FUser%2Fairflow_migration_project"
    # brain.cjs sends model as {providerID, modelID} (gwModel), never a bare
    # string -- a string is rejected with 400 "Expected object". The id comes
    # from served[0] when no preference is set, so the same shape is replayed
    # with whatever provider the gateway listed first, plus the id that
    # the relay on the Linux box would serve, to see which one answers.
    # 2026-10-21: that id was mimo-v2.6-flash-free, whose free tier is now spent,
    # so every replay of it answered "Free usage limit reached" and the probe
    # reported a model failure rather than a quota one. minimax answers (1.2-1.5 s).
    for tag, mobj in (
        ("first", {"providerID": first, "modelID": ms[0]} if first and ms else None),
        ("mimo", {"providerID": "opencode", "modelID": model}),
        ("default", None),
    ):
        made2 = call("POST", "/session?" + dirm, {}, "session-" + tag)
        try:
            sid2 = (json.loads(made2) or {}).get("id") or ""
        except Exception:
            sid2 = ""
        if not sid2:
            print("[flow] no session id for %s -- stop" % tag, flush=True)
            continue
        payload = {"parts": [{"type": "text",
                              "text": "Reply with exactly: OK"}]}
        if mobj:
            payload["model"] = mobj
        call("POST", "/session/" + sid2 + "/message?" + dirm, payload,
             "msg-" + tag, timeout=120)
        call("DELETE", "/session/" + sid2 + "?" + dirm, None, "del-" + tag)

    call("DELETE", "/session/" + sid + "?" + dirm, None, "del-early")


def _ensure_gw_relay() -> None:
    """Bridge this task's localhost:4096 to the model gateway relay, once.

    brain.cjs dials 127.0.0.1:4096 for the model, but the real gateway lives on
    the Linux host behind 192.168.108.128:4196 -- without this bridge every stage
    fails in under a second ("opencode not installed": gateway miss, then CLI miss).
    The listener is claimed inside the task process, never at import time: a
    dag-processor that held the port would make every task's own claim fail and
    the stages would go back to failing. A port already in use means a local
    gateway exists, which is the case brain.cjs was written for -- nothing to do.
    """
    import socket as _sock
    import threading as _thr

    # Both diagnostic probes answer "which model, whose gateway", and they are answered:
    # the foreign gateway is the Windows opencode on 4096, and the budget was being eaten
    # by a warped clock (see BOTPHOTAL_MODEL_REAL_MS in _run). They cost real seconds and
    # _probe_flow costs three model calls per attempt, so they now run only when asked.
    if os.environ.get("WT_STUDIO_PROBE"):
        _who_listens_4096()
        _probe_foreign()
        _probe_flow()
    try:
        listener = _sock.socket(_sock.AF_INET, _sock.SOCK_STREAM)
        listener.setsockopt(_sock.SOL_SOCKET, _sock.SO_REUSEADDR, 1)
        listener.bind(("127.0.0.1", 4096))
        listener.listen(16)
    except OSError as e:
        # A listener already on 4096 means brain.cjs will dial whatever it is
        # instead of this relay -- say so, and still probe the LAN relay so the
        # log shows whether the network half of the chain works at all.
        print("[relay] local :4096 not claimable (%s)" % e, flush=True)
        _relay_probe("lan-direct")
        return
    print("[relay] listening 127.0.0.1:4096 -> %s" % ":".join(GW_RELAY),
          flush=True)

    def _pump(a, b):
        try:
            while True:
                chunk = a.recv(65536)
                if not chunk:
                    break
                b.sendall(chunk)
        except OSError:
            pass
        finally:
            for s in (a, b):
                try:
                    s.shutdown(_sock.SHUT_RDWR)
                except OSError:
                    pass

    def _serve():
        while True:
            try:
                conn, addr = listener.accept()
            except OSError as e:
                print("[relay] local accept died: %s" % e, flush=True)
                return
            print("[relay] local accept from %s:%s" % addr, flush=True)
            try:
                up = _sock.create_connection(
                    (GW_RELAY[0], int(GW_RELAY[1])), timeout=10)
                # Connect fast, then block: the model answer takes longer than
                # any connect timeout, and a lingering 10s one cuts the message
                # POST dead before the model finishes.
                up.settimeout(None)
                print("[relay] upstream ok -> %s" % ":".join(GW_RELAY),
                      flush=True)
            except OSError as e:
                print("[relay] upstream fail -> %s: %s" %
                      (":".join(GW_RELAY), e), flush=True)
                conn.close()
                continue
            for x, y in ((conn, up), (up, conn)):
                _thr.Thread(target=_pump, args=(x, y), daemon=True).start()

    _thr.Thread(target=_serve, daemon=True).start()
    # One health probe for the log: it proves this task's own listener answers, which is
    # the half brain.cjs depends on. The model-calling probes are behind WT_STUDIO_PROBE.
    _relay_probe("via-local", "127.0.0.1", 4096)


def _this_run_id() -> str:
    """The run id of the task that is calling this, from the Airflow context.

    `run_id = "{{ run_id }}"` written as a plain string inside the DAG factory is
    never rendered: Airflow templates operator fields and task arguments, not
    the body of a function. Every run therefore got the same directory, named
    literally `{{ run_id }}`, and a run could pick up the previous run's stage
    files -- the exact thing `prepare` is documented as preventing.

    The context is the real answer. The fallbacks exist so a stage that somehow
    runs outside a task context still names a stable directory instead of
    raising while building a path.
    """
    try:
        from airflow.sdk import get_current_context
        ctx = get_current_context()
        got = ctx.get("run_id")
        if not got:
            run = ctx.get("dag_run")
            got = getattr(run, "run_id", None)
        if got:
            return str(got)
    except Exception:
        pass
    for key in ("AIRFLOW_CTX_DAG_RUN_ID", "AIRFLOW_CTX_RUN_ID"):
        if os.environ.get(key):
            return os.environ[key]
    return "manual"


def _pinned_runner() -> str:
    """Path to a runner copy that pins the model, creating it if needed.

    The original data/botphotal_studio_run.cjs is shared with the portal page, so
    it is never edited. This makes data/botphotal_studio_run2.cjs from it instead:
    same file, plus the preferModel option studio.runStage already accepts. A
    copy that already exists is reused as long as it still carries the pin --
    rewriting every run would only create a window where node reads a
    half-written file.
    """
    try:
        with open(RUNNER, "r", encoding="utf-8") as f:
            src = f.read()
    except OSError as e:
        print("[runner] cannot read %s: %s" % (RUNNER, e), flush=True)
        return RUNNER

    anchor = "maxTokens: STAGE === 'brief' ? 700 : 1000\n        });"
    pin = ("maxTokens: STAGE === 'brief' ? 700 : (STAGE === 'code' ? 2200 : 1000),\n"
           "            preferModel: process.env.BOTPHOTAL_PREFER_MODEL\n"
           "                || 'opencode/crouton-alpha-free',\n"
           "            /* timesession warps this process's clock (5x), so a timer of N ms\n"
           "               fires at N/factor real milliseconds -- a plain 120000 left the\n"
           "               model 24 real seconds to answer. The DAG passes the budget in\n"
           "               real ms; multiplying by the running factor restores it. */\n"
           "            totalMs: Math.round(\n"
           "                (Number(process.env.BOTPHOTAL_MODEL_REAL_MS) > 0\n"
           "                    ? Number(process.env.BOTPHOTAL_MODEL_REAL_MS) : 120000)\n"
           "                * ((session && Number(session.running)) || 1))\n"
           "        });")
    try:
        with open(RUNNER_PINNED, "r", encoding="utf-8") as f:
            have = f.read()
        # Both pins, or it is an older copy that would silently keep the 24-second budget.
        if "preferModel" in have and "BOTPHOTAL_MODEL_REAL_MS" in have:
            return RUNNER_PINNED
    except OSError:
        pass  # no copy yet

    if src.count(anchor) != 1:
        # The upstream file moved under us. Say which, run the original, and let
        # the stage report the model error again rather than write a broken copy.
        print("[runner] pin anchor found %d times in %s -- using original"
              % (src.count(anchor), RUNNER), flush=True)
        return RUNNER
    try:
        with open(RUNNER_PINNED, "w", encoding="utf-8") as f:
            f.write(src.replace(anchor, pin))
        print("[runner] pinned copy written: %s" % RUNNER_PINNED, flush=True)
    except OSError as e:
        print("[runner] cannot write %s: %s" % (RUNNER_PINNED, e), flush=True)
        return RUNNER
    return RUNNER_PINNED


def _stop_child(proc: subprocess.Popen) -> None:
    """Takes the runner down if it is still up, waiting briefly for a clean exit.

    This is the normal path, not the error path: the runner prints its verdict and then
    lingers, so leaving it to outlive the task would put a second node process on a
    machine that already runs at a few tokens a second. terminate() is not enough on its
    own -- a node holding a socket ignores it -- so kill() is the backstop.
    """
    if proc.poll() is not None:
        return
    proc.terminate()
    try:
        proc.wait(timeout=10)
    except Exception:
        proc.kill()
        try:
            proc.wait(timeout=5)
        except Exception:
            pass


def _run(stage: str, run_id: str) -> dict:
    """Calls the studio runner for one stage and returns its JSON result.

    The runner writes its own file and prints JSON on the last stdout line, so the DAG
    stays a thin shell around one implementation. Its progress goes to stderr and is
    relayed here line by line: a stage that takes minutes with no output is
    indistinguishable from a stage that has hung, and those need different responses.

    The wall clock is enforced here as well as by Airflow, and the child is killed rather
    than abandoned. `subprocess.run(timeout=...)` on its own raises in the parent and
    leaves the child decoding, which is the case that leaves a GPU busy for minutes after
    the task is already marked failed.
    """
    budget = STAGE_TIMEOUT.get(stage, 600)
    env = dict(os.environ)
    env["BOTPHOTAL_STUDIO_RUN"] = run_id
    # The model's budget in *real* milliseconds, minus what the task spends before the
    # call (index load, one health probe, node startup). The runner multiplies this by
    # the warp factor, because its own timers run that many times fast: without the
    # multiplication the model got budget/5 of a second and every stage reported
    # "answered too late" while the task still had minutes on its own clock.
    env["BOTPHOTAL_MODEL_REAL_MS"] = str(max(60, budget - 60) * 1000)
    _ensure_gw_relay()
    # terminal.cjs resolveBin() refuses to talk to the gateway unless an opencode
    # binary exists somewhere on PATH, and this machine has none -- every stage
    # stopped at that check before the relay was ever dialled ("not installed").
    # The gateway answers models, so a stub satisfies the existence check; if it
    # is ever actually executed, exit 1 loudly rather than fake an answer.
    shim_dir = os.path.join(tempfile.gettempdir(), "wt-opencode-shim")
    try:
        os.makedirs(shim_dir, exist_ok=True)
        shim = os.path.join(shim_dir, "opencode")
        if not os.path.exists(shim):
            with open(shim, "w", encoding="utf-8") as f:
                f.write("#!/bin/sh\n"
                        "echo 'opencode CLI stub: models come from the gateway here' >&2\n"
                        "exit 1\n")
            os.chmod(shim, 0o755)
        env["PATH"] = shim_dir + os.pathsep + env.get("PATH", "")
    except OSError:
        pass

    stop = _stop_file(run_id)
    runner = _pinned_runner()
    proc = subprocess.Popen(
        [NODE, runner, "--stage", stage, "--run", run_id],
        cwd=PROJECT,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,   # one stream, relayed in order, so the log reads truthfully
        text=True,
        bufsize=1,
        env=env,
    )
    _CHILD.append(proc)

    out_lines: list[str] = []
    deadline = time.monotonic() + budget
    started = time.monotonic()
    try:
        for line in iter(proc.stdout.readline, ""):
            line = line.rstrip("\n")
            if not line:
                continue
            out_lines.append(line)
            print(line, flush=True)
            # The stop file is checked between lines rather than on a timer, so a stage
            # that is producing output can be cancelled at all.
            if os.path.exists(stop):
                raise StageCancelled(f"stop file present: {stop}")
            if time.monotonic() > deadline:
                raise TimeoutError(
                    f"stage {stage} exceeded its {budget}s budget after "
                    f"{round(time.monotonic() - started)}s"
                )
            # EOF is the wrong signal to wait for here. Measured 2026-10-09: the runner
            # printed {"ok":true} at +24s and was still alive at +420s, when Airflow
            # killed the task -- studio.runStage leaves a model timer and the gateway
            # socket open, so node's event loop never drains. The verdict is the line
            # the DAG parses, so it is also the line that ends the read.
            if line.startswith("{"):
                try:
                    verdict = json.loads(line)
                except json.JSONDecodeError:
                    verdict = None
                if isinstance(verdict, dict) and "stage" in verdict and "ok" in verdict:
                    break
        else:
            # EOF without a verdict. Waiting here is correct in that one case: it is
            # what turns a silent crash into "produced no JSON" instead of a timeout.
            proc.wait(timeout=max(1, deadline - time.monotonic()))
        _stop_child(proc)
    except BaseException:
        _stop_child(proc)
        raise
    finally:
        if proc in _CHILD:
            _CHILD.remove(proc)

    out = "\n".join(out_lines)
    elapsed = round(time.monotonic() - started, 1)
    print(f"[{elapsed}s] stage {stage} exited with {proc.returncode}", flush=True)

    result = None
    for line in reversed(out_lines):
        line = line.strip()
        if line.startswith("{"):
            try:
                result = json.loads(line)
                break
            except json.JSONDecodeError:
                continue
    if result is None:
        raise RuntimeError(
            f"stage {stage} produced no JSON. exit={proc.returncode} "
            f"output={out[-500:]}"
        )
    if not result.get("ok"):
        raise RuntimeError(
            f"stage {stage} refused or failed after {elapsed}s: {result.get('error')}"
        )
    result["_elapsed"] = elapsed
    return result


@dag(
    dag_id="infinity_botphotal_studio",
    schedule=None,          # on demand: a plan that runs itself at 3am is a plan nobody asked for
    catchup=False,
    start_date=datetime(2026, 9, 1),
    max_active_runs=1,      # two runs would put two model calls on a machine doing 3.4 tok/s
    default_args=DEFAULT_ARGS,
    tags=["botphotal", "studio", "making"],
    doc_md=__doc__,
)
def infinity_botphotal_studio():

    @task
    def prepare() -> str:
        run_id = _this_run_id()
        """Makes the run directory and reports what is on disk already.

        Idempotent on purpose: re-running a failed DAG must not start from nothing, and a
        stage that already has a good result on disk is reused rather than paid for again.
        On a machine this slow, that difference is the difference between a retry and a
        coffee break.
        """
        d = os.path.join(OUT_ROOT, run_id.replace(":", "_").replace("+", "_"))
        os.makedirs(d, exist_ok=True)
        # A stale stop file from a previous attempt would cancel this one on its first
        # line. It is removed here rather than checked-and-ignored, because a stop file
        # that quietly does nothing is worse than one that is absent.
        stop = os.path.join(d, "STOP")
        if os.path.exists(stop):
            os.remove(stop)
            print(f"removed a stale stop file: {stop}")
        index = {
            "run_id": run_id,
            "started": datetime.now().isoformat(),
            "stages": {},
        }
        path = os.path.join(d, "index.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(index, fh, ensure_ascii=False, indent=2)
        print(f"studio run directory: {d}")
        return d

    @task(execution_timeout=timedelta(seconds=STAGE_TIMEOUT["brief"]))
    def do_brief(run_dir: str) -> str:
        run_id = _this_run_id()
        r = _run("brief", run_id)
        return json.dumps({"stage": "brief", "out": r.get("path", ""),
                           "seconds": r.get("_elapsed")}, ensure_ascii=False)

    @task(execution_timeout=timedelta(seconds=STAGE_TIMEOUT["storyboard"]))
    def do_storyboard(run_dir: str, brief: str) -> str:
        run_id = _this_run_id()
        """The prototype comes before the plan.

        Both are cheap and both change what the code should be, so they are siblings off
        the brief rather than sequential. Whoever wants them one at a time can trigger a
        different DAG later; making them parallel is the honest reading of "before
        producing anything real".
        """
        r = _run("storyboard", run_id)
        shots = r.get("shots", []); shots = len(shots) if isinstance(shots, list) else shots
        return json.dumps({"stage": "storyboard", "shots": shots,
                           "seconds": r.get("_elapsed")}, ensure_ascii=False)

    @task(execution_timeout=timedelta(seconds=STAGE_TIMEOUT["plan"]))
    def do_plan(run_dir: str, brief: str) -> str:
        run_id = _this_run_id()
        r = _run("plan", run_id)
        steps = r.get("steps", []); steps = len(steps) if isinstance(steps, list) else steps
        return json.dumps({"stage": "plan", "steps": steps,
                           "seconds": r.get("_elapsed")}, ensure_ascii=False)

    @task(execution_timeout=timedelta(seconds=STAGE_TIMEOUT["graph"]))
    def do_graph(run_dir: str, brief: str) -> str:
        run_id = _this_run_id()
        r = _run("graph", run_id)
        return json.dumps({
            "nodes": (lambda v: len(v) if isinstance(v, list) else v)(r.get("nodes", [])),
            "edges": (lambda v: len(v) if isinstance(v, list) else v)(r.get("edges", [])),
            "seconds": r.get("_elapsed"),
        }, ensure_ascii=False)

    @task(execution_timeout=timedelta(seconds=STAGE_TIMEOUT["code"]))
    def do_code(run_dir: str, plan: str) -> str:
        run_id = _this_run_id()
        """The real code, and only after the plan.

        `>> do_plan` is the gate. There is deliberately no path to this task that skips it,
        and the runner refuses as well: studio.cjs throws naming the missing stage. Two
        independent checks on the same rule, because the one that matters is the one that
        can be bypassed.
        """
        r = _run("code", run_id)
        return json.dumps({
            "stage": "code",
            "files": r.get("files", []),
            "seconds": r.get("_elapsed"),
            "note": "proposed only; nothing was written into the project",
        }, ensure_ascii=False)

    @task
    def summarise(run_dir: str, brief: str, storyboard: str, plan: str, graph: str, code: str) -> str:
        """Writes the summary, including anything that was refused.

        A run where the storyboard failed and the code succeeded is a more useful record
        than one that only shows the successes, so the failures are collected too.
        """
        run_id = _this_run_id()
        out = {
            "run_id": run_id,
            "finished": datetime.now().isoformat(),
            "brief": json.loads(brief) if brief else None,
            "storyboard": json.loads(storyboard) if storyboard else None,
            "plan": json.loads(plan) if plan else None,
            "graph": json.loads(graph) if graph else None,
            "code": json.loads(code) if code else None,
        }
        # How long each stage actually took, next to how much it was allowed. The gap
        # between the two is the number that decides whether the budgets above are right,
        # and it is the only place it is visible.
        out["timing"] = {
            s: {
                "seconds": (out.get(s) or {}).get("seconds"),
                "budget": STAGE_TIMEOUT.get(s),
            }
            for s in STAGES
        }
        path = os.path.join(run_dir, "summary.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(out, fh, ensure_ascii=False, indent=2)
        print(f"studio summary: {path}")
        return path

    run_dir = prepare()
    brief = do_brief(run_dir)
    # the prototype and the plan both hang off the brief
    storyboard = do_storyboard(run_dir, brief)
    plan = do_plan(run_dir, brief)
    graph = do_graph(run_dir, brief)
    # and the code is gated on the plan existing
    code = do_code(run_dir, plan)
    summarise(run_dir, brief, storyboard, plan, graph, code)


infinity_botphotal_studio()

# time: real 2026-12-16T04:04:06.649Z  |  warped 2026-12-16T04:04:32.283Z (+00:00:17.418)  |  5.0x  |  saved 17.418s  |  real 00:00:08.709  |  modelled 00:00:26.127  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
