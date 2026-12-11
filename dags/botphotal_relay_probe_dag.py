# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.096929
"""botphotal_relay_probe - prove the studio can reach a model gateway, before
do_brief dies trying.

Why this DAG exists (measured 2026-10-24):
  * infinity_botphotal_studio/do_brief died with "the model did not answer"
    (relay 127.0.0.1:4197 timeout) and took 5 downstream tasks with it;
    28 of 30 runs failed.
  * Measured at 22:40: 4197 had no listener in WSL and none in Windows
    either. It was dead outright, not slow. Nothing said so except the task
    that died on its own.
  * A probe straight from WSL: connection refused = dead, timeout = hanging.

What changed on 2026-11-10, and why (all measured):
  * The probe watched 127.0.0.1:4197, a Windows portproxy that forwards to
    the gateway on the Mint VM. That portproxy needs an ADMIN token to
    create ("The requested operation requires elevation"), and no such rule
    exists in the registry (HKLM\\...\\Services\\PortProxy\\v4tov4 does not
    exist). So the probe was watching a port that could not be brought back
    by anything on this box -- it was guaranteed to alarm forever.

  * Meanwhile the gateway IS reachable from WSL, directly: 127.0.0.1:4096
    answers GET /api/info with 401 without a password and with the password
    it answers with JSON ({"version":"2.2.6",...}). Measured from the
    distro. A WSL task cannot bind 4096 (EADDRINUSE), so the studio's own
    "local :4096 -> relay" bridge cannot even start -- it prints "local
    :4096 not claimable" and returns, and the model call then depends on
    whatever already listens there.

  * So the port this probe watches was not the port the studio used. The
    fix is to probe the gateway the studio actually dials, and to probe it
    the way the studio uses it: with the password, asking for JSON. A TCP
    connect alone proves nothing here -- /global/health answers 200 with
    the web UI's HTML on every path, because opencode v2 serves its SPA
    for unknown routes.

The probe reports; it does not start or stop anything. The relay belongs to
botphotal and the intent behind stopping it is not ours to guess.
"""

from __future__ import annotations
__version__ = "1.1.0"

import datetime
import json
import socket
import urllib.error
import urllib.request
from pathlib import Path

from airflow.sdk import dag, task

# The project moved C: -> F:; the /mnt/c copy is a stale read-only fragment
# (measured 2026-12-10). Derive from this file, F: root as fallback.
PROJECT = Path(__file__).resolve().parent.parent
if not (PROJECT / "dags").is_dir():
    PROJECT = Path("/mnt/f/Users/User/airflow_migration_project")
SHARED = PROJECT / "data" / "agent_memory" / "shared.md"
MEMORY_DIR = PROJECT / "data" / "agent_memory"

# The gateway the studio's brain.cjs dials, from inside the distro.
GATEWAY = ("127.0.0.1", 4096)
# The password file the brain and the MCP servers also read.
# The profile moved C: -> F: (measured 2026-12-10: missing on /mnt/c,
# present on /mnt/f).
TOKEN_FILE = Path("/mnt/f/ProgramData/whatisthis/opencode-gateway.pw")
# The legacy relay, kept only so the report can say whether it came back.
LEGACY_RELAY = ("127.0.0.1", 4197)


def _alert(text: str) -> None:
    stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = "\n[%s] [WARN] botphotal_relay_probe: %s" % (stamp, text)
    try:
        SHARED.parent.mkdir(parents=True, exist_ok=True)
        with open(SHARED, "a", encoding="utf-8") as f:
            f.write(line)
    except OSError:
        pass
    print(line.strip(), flush=True)


def _tcp_state(host: str, port: int, timeout: float = 3.0) -> str:
    """'up' / 'refused' / 'timeout' -- values that tell each other apart."""
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return "up"
    except ConnectionRefusedError:
        return "refused"
    except OSError as exc:
        return "timeout" if "timed out" in str(exc).lower() else "error: %s" % exc


def _token() -> str:
    for p in (TOKEN_FILE, Path(r"F:\ProgramData\whatisthis\opencode-gateway.pw")):
        try:
            tok = p.read_text(encoding="ascii").strip()
            if tok:
                return tok
        except OSError:
            continue
    return ""


def _gateway_state(host: str, port: int, timeout: int = 12) -> dict:
    """Ask the gateway who it is, the way the studio asks.

    A TCP connect is not enough: opencode v2 answers every unknown path with
    its web UI, so a 200 there means "a web server answered", not "the
    gateway is up". /api/info answers JSON and 401 without a password, which
    is the honest signal: the server is there and it wants the password.
    """
    out = {"host": host, "port": port, "tcp": _tcp_state(host, port)}
    url = "http://%s:%d/api/info" % (host, port)
    req = urllib.request.Request(url)
    tok = _token()
    if tok:
        import base64
        raw = ("opencode:" + tok).encode()
        req.add_header("Authorization", "Basic " + base64.b64encode(raw).decode())
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read()
            ctype = resp.headers.get("Content-Type", "")
            out["http"] = resp.status
            out["content_type"] = ctype
            if "json" in ctype.lower():
                try:
                    info = json.loads(body or b"{}")
                    out["gateway_version"] = info.get("version")
                    out["gateway_pid"] = info.get("pid")
                    out["state"] = "up"
                except ValueError:
                    out["state"] = "up-unparseable"
            else:
                # A 200 with HTML is the SPA: the port is answering something
                # that is not the API.
                out["state"] = "not-the-api"
    except urllib.error.HTTPError as exc:
        out["http"] = exc.code
        # 401 means the gateway is there and wants the password we did not
        # have (or the wrong one). It is NOT a dead port.
        out["state"] = "up-unauthenticated" if exc.code == 401 else "http-%s" % exc.code
    except Exception as exc:                                    # noqa: BLE001
        out["state"] = "unreachable"
        out["error"] = "%s: %s" % (type(exc).__name__, exc)
    return out


@dag(
    schedule="*/15 * * * *",
    start_date=datetime.datetime(2026, 10, 24),
    catchup=False,
    is_paused_upon_creation=False,
    max_active_runs=3,
    default_args={"owner": "admin"},
    tags=["guard", "botphotal", "relay"],
)
def botphotal_relay_probe():
    @task
    def probe_relay() -> dict:
        gw = _gateway_state(*GATEWAY)
        legacy = _tcp_state(*LEGACY_RELAY)
        out = {
            "gateway": gw,
            "legacy_relay": "%s:%s=%s" % (LEGACY_RELAY[0], LEGACY_RELAY[1], legacy),
            "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }
        ok = gw.get("state") in ("up", "up-unauthenticated")
        out["ok"] = ok
        if not ok:
            _alert("gateway %s:%s is %s (%s) -- infinity_botphotal_studio/do_brief "
                   "will fail its next run"
                   % (gw["host"], gw["port"], gw.get("state"), gw.get("error", gw.get("tcp", "?"))))
        else:
            print("[relay-probe] gateway %s:%s is %s%s"
                  % (gw["host"], gw["port"], gw["state"],
                     (" v" + str(gw["gateway_version"])) if gw.get("gateway_version") else ""),
                  flush=True)
            # The legacy relay is reported, never alarmed about: it needs an
            # admin token to create, so its absence is a fact of this box,
            # not a fault to chase every fifteen minutes.
            if legacy != "up":
                print("[relay-probe] legacy relay %s:%s is %s (not used: the "
                      "gateway is reached directly)" % (LEGACY_RELAY[0], LEGACY_RELAY[1], legacy),
                      flush=True)
        return out

    probe_relay()


botphotal_relay_probe()
