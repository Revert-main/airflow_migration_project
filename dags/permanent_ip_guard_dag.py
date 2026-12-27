# Permanent-IP guard - Airflow side of the two-tier address system
# (owner order 2026-12-09: the address must not move when the Wi-Fi
# router changes; measure the current IP, commit it to the permanent one,
# using real Airflow to do the work).
#
# The Windows SYSTEM task whatisthis-static-ip (boot + network-profile
# event + every 5 min, script static-ip-permanent.ps1) is the privileged
# actuator. This DAG is the Airflow half of the same system:
#   measure  -> read the live Wi-Fi state through powershell.exe
#   ensure   -> if unhealthy, make one best-effort actuator attempt
#               (from the WSL user context this often lacks privilege -
#               the SYSTEM task is the actuator that counts)
#   verify   -> re-measure, then commit infinity_memory/lan_ip.json
#               (permanent=192.168.1.23, mint=192.168.196.1, current_ip,
#               gateways, ssid, measured_at) and alert on drift
#
# Healthy states (measured 2026-12-09, converged-state rule added 2026-12-12
# to match actuator v3 and the owner decision - permanent .23 long-term):
#   * two-tier:   DHCP Enabled + a Dhcp lease + .23 present + default route
#   * converged:  .23 present as Manual + default route answering, DHCP
#                 Disabled (the actuator's own converged state -- the old
#                 definition reported this healthy box unhealthy forever
#                 and re-ran the actuator every 5 minutes for nothing)
# Unhealthy = .23 absent, or no default route, or neither state above.
# The actuator script heals the legacy full-static state and the lease-less
# home state; this DAG only reports and nudges.
#
# House rules honoured (same as win_task_guard):
#   * never raise at import (this file must stay parseable)
#   * every probe has a timeout; a hung probe is a hung scheduler tick
#   * tasks return dicts; truth lives in the report/commit files and in
#     the shared.md alert, never in a raised exception

from __future__ import annotations
__version__ = "1.0.0"

import datetime
import json
import os
import re
import subprocess
from pathlib import Path

from airflow.sdk import dag, task

# Self-locating (newer DAG convention): the /mnt/c copy of this project is
# stale - Airflow scans /mnt/f, so write reports next to the DAG's own tree.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
REPORT = PROJECT_ROOT / "data" / "permanent_ip_last.json"
COMMIT = PROJECT_ROOT / "infinity_memory" / "lan_ip.json"
SHARED = PROJECT_ROOT / "data" / "agent_memory" / "shared.md"
SCRIPT = "static-ip-permanent.ps1"

PERMANENT_IP = "192.168.1.23"
MINT_IP = "192.168.196.1"  # VMnet8 static on the Windows host - never moves
POWERSHELL = "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe"
# 2026-12-27: this DAG runs on the MINT vm, not inside WSL -- /mnt/c does not
# exist here (Windows drives arrive as /mnt/C..N cifs mounts) and there is no
# powershell.exe to exec, so every run died with FileNotFoundError before it
# measured anything. The portal's POST /api/run-ps is the channel that answers
# from this box (same route group_function_dag uses, fileAuth + x-web-token,
# measured 975 ms round trip). Same script, executed on Windows instead.
PORTAL = os.environ.get("PERMANENT_IP_PORTAL", "http://192.168.196.1").rstrip("/")
TOKEN_FILE = Path.home() / ".config" / "whatisthis" / "exec.token"

PS_PROBE = r"""
$ErrorActionPreference = 'SilentlyContinue'
$addrs = @(Get-NetIPAddress -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike '169.254.*' } |
  ForEach-Object { [pscustomobject]@{ ip = $_.IPAddress; prefix = $_.PrefixLength; origin = "$($_.PrefixOrigin)" } })
$dhcp = "$((Get-NetIPInterface -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4).Dhcp)"
$gws = @(Get-NetRoute -InterfaceAlias 'Wi-Fi' -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' |
  Sort-Object RouteMetric |
  ForEach-Object { [pscustomobject]@{ next_hop = $_.NextHop; metric = $_.RouteMetric } })
$ssid = ''
foreach ($line in (netsh wlan show interfaces 2>$null)) {
  if ($line -match '^\s*SSID\s+:\s+(.+?)\s*$') { $ssid = $Matches[1].Trim(); break }
}
[pscustomobject]@{ addresses = $addrs; dhcp = $dhcp; gateways = $gws; ssid = $ssid } |
  ConvertTo-Json -Compress -Depth 4
"""


def _alert(text: str) -> None:
    """Same channel as win_task_guard: the shared memory file, never HTTP."""
    stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    line = "\n[%s] [WARN] permanent_ip_guard: %s" % (stamp, text)
    try:
        SHARED.parent.mkdir(parents=True, exist_ok=True)
        with open(SHARED, "a", encoding="utf-8") as f:
            f.write(line)
    except OSError:
        pass
    print(line.strip(), flush=True)


def _to_windows_path(path: Path) -> str:
    """WSL path -> Windows path for powershell.exe (infinity_helpers pattern)."""
    try:
        proc = subprocess.run(
            ["wslpath", "-w", str(path)],
            capture_output=True, text=True, timeout=30, stdin=subprocess.DEVNULL)
        if proc.returncode == 0 and proc.stdout.strip():
            return proc.stdout.strip()
    except Exception:  # noqa: BLE001 - fall through to the regex translation
        pass
    m = re.match(r"^/mnt/([a-zA-Z])(/.*)$", str(path))
    if m:
        return m.group(1).upper() + ":" + m.group(2).replace("/", "\\")
    return str(path)


def _assess(state: dict) -> dict:
    """Healthy = permanent present + a default route + (two-tier or converged).

    Two-tier: DHCP Enabled with a Dhcp lease (the 2026-12-09 home state).
    Converged: the permanent address itself is Manual and a gateway answers
    (actuator v3's converged state, owner decision 2026-12-11/12). Either
    way links never move; the old definition demanded DHCP always, so the
    converged box alerted unhealthy every 5 minutes forever.
    """
    addrs = state.get("addresses") or []
    perm = next((a for a in addrs if a.get("ip") == PERMANENT_IP), None)
    lease = next((a for a in addrs if a.get("origin") == "Dhcp"), None)
    current = (lease or {}).get("ip") or (perm or {}).get("ip")
    two_tier = bool(lease and state.get("dhcp") == "Enabled")
    converged = bool(perm and perm.get("origin") == "Manual")
    healthy = bool(perm and state.get("gateways") and (two_tier or converged))
    return {
        "permanent_present": bool(perm),
        "permanent_origin": (perm or {}).get("origin"),
        "lease_ip": (lease or {}).get("ip"),
        "current_ip": current,
        "healthy": healthy,
    }


def _portal_probe() -> str:
    """PS_PROBE executed on Windows through POST /api/run-ps.

    The local exec path does not exist on this box (see PORTAL), so the same
    script runs on the Windows side and comes back as the portal's `out`.
    Raises only what _probe() records -- never propagates to the scheduler.
    """
    import urllib.request
    token = TOKEN_FILE.read_text(encoding="utf-8").strip()
    if not token:
        raise RuntimeError("exec.token is empty")
    body = json.dumps({"command": PS_PROBE, "timeout_ms": 29000}).encode()
    req = urllib.request.Request(
        PORTAL + "/api/run-ps", data=body, method="POST",
        headers={"Content-Type": "application/json",
                 "x-web-token": token, "Connection": "close"})
    with urllib.request.urlopen(req, timeout=45) as resp:
        data = json.loads(resp.read() or b"null")
    if not data.get("ok"):
        raise RuntimeError("run-ps failed: %s"
                           % str(data.get("error") or data.get("out"))[:200])
    return (data.get("out") or "").strip()


def _probe() -> dict:
    """One measured snapshot of the Windows Wi-Fi state (never raises)."""
    raw = ""
    try:
        proc = subprocess.run(
            [POWERSHELL, "-NoProfile", "-NonInteractive", "-Command", PS_PROBE],
            capture_output=True, text=True, timeout=120,
            stdin=subprocess.DEVNULL)
        raw = (proc.stdout or "").strip()
        if not raw:
            return {"ok": False, "error": "empty probe output",
                    "stderr": (proc.stderr or "")[:200]}
    except FileNotFoundError:
        try:
            raw = _portal_probe()
        except Exception as exc:  # noqa: BLE001 - recorded, never swallowed
            return {"ok": False,
                    "error": f"portal probe {type(exc).__name__}: {exc}"}
        if not raw:
            return {"ok": False, "error": "portal probe returned empty output"}
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "powershell probe timed out after 120s"}
    except Exception as exc:  # noqa: BLE001 - recorded, never swallowed
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
    try:
        data = json.loads(raw)
    except ValueError:
        return {"ok": False, "error": "unparseable json", "head": raw[:300]}
    if not isinstance(data, dict):
        return {"ok": False, "error": "unexpected probe shape", "head": raw[:300]}

    def as_list(value):
        if value is None:
            return []
        return value if isinstance(value, list) else [value]

    state = {
        "ok": True,
        "measured_at": datetime.datetime.utcnow().isoformat() + "Z",
        "addresses": as_list(data.get("addresses")),
        "dhcp": data.get("dhcp"),
        "gateways": as_list(data.get("gateways")),
        "ssid": data.get("ssid") or "",
    }
    state.update(_assess(state))
    return state


@dag(
    schedule="*/5 * * * *",            # matches the SYSTEM actuator cadence
    start_date=datetime.datetime(2026, 12, 9),
    catchup=False,
    is_paused_upon_creation=False,
    max_active_runs=1,                  # ensure/renew can take a minute
    default_args={"owner": "admin"},
    tags=["guard", "network", "windows", "ip"],
)
def permanent_ip_guard():
    @task
    def measure_windows_ip() -> dict:
        """Snapshot the live state; the report file always holds the last run."""
        state = _probe()
        try:
            REPORT.write_text(json.dumps(state, indent=1), encoding="utf-8")
        except OSError:
            pass
        return state

    @task
    def ensure_permanent_ip(state: dict) -> dict:
        """One best-effort actuator attempt when measure says unhealthy.

        From the WSL user context the privileged calls inside the actuator
        (New-NetIPAddress, ipconfig /renew) may be denied - that is
        expected and recorded; the SYSTEM task running the same script
        every 5 minutes is the actuator that can actually apply changes.
        """
        if not state.get("ok"):
            return {"ok": False, "skipped": True,
                    "reason": "measure failed - not touching the adapter blind"}
        if state.get("healthy"):
            return {"ok": True, "action": "already-correct"}
        try:
            proc = subprocess.run(
                [POWERSHELL, "-NoProfile", "-NonInteractive",
                 "-ExecutionPolicy", "Bypass", "-File",
                 _to_windows_path(PROJECT_ROOT / SCRIPT)],
                capture_output=True, text=True, timeout=180,
                stdin=subprocess.DEVNULL)
            return {
                "ok": proc.returncode == 0,
                "action": "ran-actuator",
                "exit": proc.returncode,
                "stdout_tail": (proc.stdout or "")[-500:],
                "stderr_tail": (proc.stderr or "")[-500:],
            }
        except subprocess.TimeoutExpired:
            return {"ok": False, "action": "actuator-timeout",
                    "error": "actuator timed out after 180s"}
        except Exception as exc:  # noqa: BLE001 - recorded, never swallowed
            return {"ok": False, "action": "actuator-error",
                    "error": f"{type(exc).__name__}: {exc}"}

    @task
    def verify_and_commit(ensure: dict) -> dict:
        """Re-measure, commit lan_ip.json, alert to shared.md on drift."""
        state = _probe()
        if not state.get("ok"):
            _alert(f"verify probe failed: {state.get('error')!r} ensure={ensure}")
            return {"ok": False, "committed": False, "state": state, "ensure": ensure}

        commit = {
            "measured_at": state["measured_at"],
            "permanent": PERMANENT_IP,
            "mint": MINT_IP,
            "current_ip": state["current_ip"],
            "permanent_present": state["permanent_present"],
            "permanent_origin": state["permanent_origin"],
            "lease_ip": state["lease_ip"],
            "healthy": state["healthy"],
            "dhcp": state["dhcp"],
            "gateways": state["gateways"],
            "ssid": state["ssid"],
            "addresses": state["addresses"],
        }
        written = True
        try:
            COMMIT.write_text(json.dumps(commit, indent=1), encoding="utf-8")
        except OSError:
            written = False

        if not state["healthy"]:
            _alert(
                "permanent %s unhealthy: present=%s origin=%s dhcp=%s lease=%s "
                "gateways=%s ssid=%s ensure_ok=%s ensure_action=%s" % (
                    PERMANENT_IP, state["permanent_present"],
                    state["permanent_origin"], state["dhcp"], state["lease_ip"],
                    state["gateways"], state["ssid"],
                    ensure.get("ok"), ensure.get("action")))
        return {"ok": bool(state["healthy"]), "committed": written,
                "state": commit, "ensure": ensure}

    measured = measure_windows_ip()
    ensured = ensure_permanent_ip(measured)
    verify_and_commit(ensured)


permanent_ip_guard()
