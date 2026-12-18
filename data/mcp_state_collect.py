"""mcp_state_collect - one-shot live snapshot of the MCP ecosystem on this box.

Collected sections (all measured, nothing inferred):

  opencode_list    `opencode mcp list` under the serving profile
                   (C:\\Users\\This-Project - the profile the long-lived
                   `opencode serve --service` runs under; measured 34 lines:
                   19 connected + 15 disabled). Per-server status verbatim.
  config_profiles  declared servers in both profile configs (F: and C:):
                   server count, `disabled: true` count, stray `enabled` keys
                   (the 2026-12-13 bug class - `enabled` is ignored under
                   mcp.servers.* so a stray key means a server the file claims
                   is off but actually runs), and `/mnt/c/` path references
                   (stale-drive drift detector).
  processes        pwsh measurement: total/python/node/conhost counts, free
                   RAM, per-command-line duplicate groups (roots = process
                   whose parent is absent or has a different command line, so
                   the .venv shim child does not count as a generation), and
                   dead-parent root counts (genuinely leaked generations).
  reaper           tail of logs/reap_stuck.log: last SUMMARY line and the
                   number of REAP-MCP-DUP kills in the last 24 h.

Usage:
    python mcp_state_collect.py              # collect, write latest+history
    python mcp_state_collect.py --json       # print snapshot JSON only
    python mcp_state_collect.py --json --write

The Airflow DAG mcp_state_ingest runs this every 15 minutes as Windows python
(see dags/mcp_state_ingest_dag.py for why the mixed-path launch matters).
Exit code 0 whenever a snapshot was produced (partial sections carry an
`errors` list); 3 only when every section failed.
"""

from __future__ import annotations

import argparse
import base64
import datetime
import json
import os
import re
import shutil
import socket
import subprocess
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent
PROJECT_ROOT = DATA.parent
LATEST = DATA / "mcp_state_latest.json"
HISTORY = DATA / "mcp_state_history.jsonl"
REAPER_LOG = PROJECT_ROOT / "logs" / "reap_stuck.log"

# The serving profile: `opencode serve --service` (desktop cli) runs as
# This-Project, so `opencode mcp list` must be measured under this USERPROFILE
# or it reads the other profile's config and reports a different server set.
SERVING_USERPROFILE = r"C:\Users\This-Project"
PROFILE_CONFIGS = [
    Path(r"F:\Users\User\.config\opencode\opencode.json"),
    Path(r"C:\Users\This-Project\.config\opencode\opencode.json"),
]
KEY_PORTS = [80, 4096, 5000, 8022, 8091, 8192, 8193, 8788]


def _log(msg: str) -> None:
    print(msg, file=sys.stderr)


def _find_opencode(env: dict) -> list[str] | None:
    """Resolve an invocable opencode argv prefix, preferring the real .exe.

    The npm .cmd shim cannot be CreateProcess'd directly from Python without
    a shell, so the node_modules bin .exe (what the shim execs) comes first.
    """
    appdata = Path(env.get("APPDATA", ""))
    candidates = [
        appdata / "npm" / "node_modules" / "@opencode" / "cli" / "bin" / "opencode.exe",
        Path(SERVING_USERPROFILE) / "AppData" / "Roaming" / "npm" / "node_modules"
        / "@opencode" / "cli" / "bin" / "opencode.exe",
    ]
    for cand in candidates:
        if cand.exists():
            return [str(cand)]
    found = shutil.which("opencode.exe", path=env.get("PATH"))
    if found:
        return [found]
    shim = shutil.which("opencode.cmd", path=env.get("PATH"))
    if shim:
        return ["cmd", "/c", shim]
    return None


def collect_opencode_list(timeout: int = 180) -> dict:
    env = dict(os.environ)
    env["USERPROFILE"] = SERVING_USERPROFILE
    env["APPDATA"] = str(Path(SERVING_USERPROFILE) / "AppData" / "Roaming")
    env["LOCALAPPDATA"] = str(Path(SERVING_USERPROFILE) / "AppData" / "Local")
    npm_dir = str(Path(env["APPDATA"]) / "npm")
    env["PATH"] = npm_dir + os.pathsep + env.get("PATH", "")

    argv = _find_opencode(env)
    if not argv:
        return {"ok": False, "error": "opencode executable not found", "servers": []}
    try:
        # opencode prints UTF-8 status glyphs; the locale default (cp1252)
        # mangles them and the old anchored regex then matched nothing.
        proc = subprocess.run(
            [*argv, "mcp", "list"], capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=timeout, env=env,
        )
    except Exception as exc:  # timeout, OSError - measurement failure, not a guess
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}", "servers": []}

    servers = []
    status_re = re.compile(r"([A-Za-z0-9][\w.-]*)\s+(connected|disabled)\b")
    for line in (proc.stdout or "").splitlines():
        m = status_re.search(line)
        if m:
            servers.append({"name": m.group(1), "status": m.group(2)})
    connected = sum(1 for s in servers if s["status"] == "connected")
    return {
        "ok": bool(servers),
        "error": None if servers else (proc.stderr or proc.stdout or "")[:300].strip(),
        "profile": SERVING_USERPROFILE,
        "exe": argv[-1],
        "returncode": proc.returncode,
        "total": len(servers),
        "connected": connected,
        "disabled": len(servers) - connected,
        "servers": sorted(servers, key=lambda s: s["name"]),
    }


def _loads_jsonc(raw: str) -> dict:
    """Parse opencode's JSONC leniently: strict JSON first, then the two
    relaxations opencode itself allows - full-line // comments and trailing
    commas. (The C: profile config uses both; strict json fails on
    line 2. PowerShell's ConvertFrom-Json tolerates them, which is why the
    defect was invisible from pwsh-side checks.)"""
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        pass
    lines = [ln for ln in raw.splitlines() if not ln.lstrip().startswith("//")]
    text = re.sub(r",(\s*[}\]])", r"\1", "\n".join(lines))
    return json.loads(text)


def collect_config_profiles() -> list[dict]:
    out = []
    for path in PROFILE_CONFIGS:
        entry: dict = {"path": str(path), "exists": path.exists()}
        if not path.exists():
            entry["error"] = "missing"
            out.append(entry)
            continue
        raw = path.read_text(encoding="utf-8", errors="replace")
        entry["mnt_c_refs"] = raw.count("/mnt/c/")
        try:
            cfg = _loads_jsonc(raw)
            servers = cfg.get("mcp", {}).get("servers", {}) or {}
            entry["servers"] = len(servers)
            entry["disabled"] = sum(1 for v in servers.values() if v.get("disabled") is True)
            # `enabled` under mcp.servers.* is not in the schema and is ignored;
            # any occurrence is a latent "file says off, server runs" bug.
            entry["stray_enabled"] = sum(1 for v in servers.values() if "enabled" in v)
        except Exception as exc:
            entry["error"] = f"{type(exc).__name__}: {exc}"
        out.append(entry)
    return out


_PWSH_SCRIPT = r"""
$ErrorActionPreference = 'Continue'
$os = Get-CimInstance Win32_OperatingSystem
$procs = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue)
$byId = @{}
foreach ($p in $procs) { $byId[[int]$p.ProcessId] = $p }
$items = @($procs | Where-Object { ($_.Name -eq 'python.exe' -or $_.Name -eq 'node.exe') -and $_.CommandLine })
$dup = @()
foreach ($g in ($items | Group-Object CommandLine)) {
    $roots = @($g.Group | Where-Object {
        $par = $byId[[int]$_.ParentProcessId]
        (-not $par) -or ($par.CommandLine -ne $_.CommandLine)
    })
    if ($roots.Count -gt 1) {
        $dead = 0
        foreach ($r in $roots) {
            $par = $byId[[int]$r.ParentProcessId]
            if ((-not $par) -or ($par.CreationDate -and $par.CreationDate -gt $r.CreationDate)) { $dead++ }
        }
        $dup += [pscustomobject]@{
            sig = (($g.Name -replace '\s+', ' ').Trim())
            procs = [int]$g.Count
            roots = [int]$roots.Count
            dead_parent_roots = [int]$dead
        }
    }
}
$want = @(80, 4096, 5000, 8022, 8091, 8192, 8193, 8788)
$c = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue)
$up = @(); $down = @()
foreach ($wp in $want) {
    if ($c | Where-Object { $_.LocalPort -eq $wp }) { $up += $wp } else { $down += $wp }
}
[pscustomobject]@{
    free_gb = [math]::Round($os.FreePhysicalMemory / 1MB, 2)
    total_procs = $procs.Count
    python_procs = @($procs | Where-Object { $_.Name -eq 'python.exe' }).Count
    node_procs = @($procs | Where-Object { $_.Name -eq 'node.exe' }).Count
    conhost_procs = @($procs | Where-Object { $_.Name -eq 'conhost.exe' }).Count
    dup_groups = @($dup | Sort-Object roots -Descending | Select-Object -First 25)
    ports_up = $up
    ports_down = $down
} | ConvertTo-Json -Depth 4 -Compress
"""


def _find_pwsh() -> str | None:
    for cand in (r"F:\Program Files\PowerShell\7\pwsh.exe", shutil.which("pwsh"), shutil.which("powershell")):
        if cand and Path(cand).exists():
            return cand
    return None


def collect_processes(timeout: int = 180) -> dict:
    pwsh = _find_pwsh()
    if not pwsh:
        return {"ok": False, "error": "pwsh/powershell not found"}
    encoded = base64.b64encode(_PWSH_SCRIPT.encode("utf-16le")).decode("ascii")
    try:
        proc = subprocess.run(
            [pwsh, "-NoProfile", "-EncodedCommand", encoded],
            capture_output=True, text=True, timeout=timeout,
        )
    except Exception as exc:
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
    raw = (proc.stdout or "").strip()
    start = raw.find("{")
    if start < 0:
        return {"ok": False, "error": f"no JSON in pwsh output: {raw[:200]}"}
    try:
        # raw_decode from the first brace: pwsh may append CLIXML/progress
        # noise after the JSON object on the same stream.
        data, _end = json.JSONDecoder().raw_decode(raw, start)
    except Exception as exc:
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
    data["ok"] = True
    data["key_ports"] = KEY_PORTS
    return data


def collect_reaper() -> dict:
    out: dict = {"log_path": str(REAPER_LOG), "exists": REAPER_LOG.exists()}
    if not REAPER_LOG.exists():
        out["error"] = "missing"
        return out
    lines = REAPER_LOG.read_text(encoding="utf-8", errors="replace").splitlines()
    summaries = [ln for ln in lines if " SUMMARY " in ln]
    out["last_summary"] = summaries[-1][20:] if summaries else None
    cutoff = datetime.datetime.now() - datetime.timedelta(hours=24)
    kills = 0
    for ln in lines:
        if "REAP-MCP-DUP " not in ln and "REAP-MCP-DUP-FAIL" not in ln:
            continue
        try:
            stamp = datetime.datetime.strptime(ln[:19], "%Y-%m-%d %H:%M:%S")
        except ValueError:
            continue
        if stamp >= cutoff:
            kills += 1
    out["mcp_dup_kills_24h"] = kills
    return out


def collect() -> dict:
    errors: list[str] = []
    snapshot: dict = {
        "schema": 1,
        "generated_at": datetime.datetime.now().isoformat(timespec="seconds"),
        "host": socket.gethostname(),
    }
    for key, fn in (
        ("opencode_list", collect_opencode_list),
        ("config_profiles", collect_config_profiles),
        ("processes", collect_processes),
        ("reaper", collect_reaper),
    ):
        try:
            snapshot[key] = fn()
        except Exception as exc:  # a section failing must not lose the others
            snapshot[key] = {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
            errors.append(f"{key}: {exc}")
    snapshot["errors"] = errors
    return snapshot


def write_snapshot(snapshot: dict) -> None:
    LATEST.write_text(json.dumps(snapshot, indent=2), encoding="utf-8")
    with HISTORY.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(snapshot, separators=(",", ":")) + "\n")
    _log(f"wrote {LATEST} and appended {HISTORY}")


def _any_section_ok(snapshot: dict) -> bool:
    if snapshot.get("opencode_list", {}).get("ok"):
        return True
    if snapshot.get("processes", {}).get("ok"):
        return True
    return any(p.get("servers") is not None for p in snapshot.get("config_profiles", []))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--json", action="store_true", help="print snapshot JSON to stdout")
    ap.add_argument("--write", action="store_true", help="write latest + history files")
    args = ap.parse_args()

    snapshot = collect()
    if args.write or not args.json:
        write_snapshot(snapshot)
    if args.json:
        print(json.dumps(snapshot))
    else:
        ol = snapshot.get("opencode_list", {})
        pr = snapshot.get("processes", {})
        print(f"opencode list : total={ol.get('total')} connected={ol.get('connected')} "
              f"disabled={ol.get('disabled')} ok={ol.get('ok')}")
        print(f"processes     : total={pr.get('total_procs')} python={pr.get('python_procs')} "
              f"node={pr.get('node_procs')} freeGB={pr.get('free_gb')} "
              f"dup_groups={len(pr.get('dup_groups') or [])}")
        print(f"errors        : {snapshot.get('errors')}")
    return 0 if _any_section_ok(snapshot) else 3


if __name__ == "__main__":
    raise SystemExit(main())

# time: real 2026-12-16T04:04:05.998Z  |  warped 2026-12-16T04:04:30.331Z (+00:00:16.118)  |  5.0x  |  saved 16.118s  |  real 00:00:08.058  |  modelled 00:00:24.176  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
