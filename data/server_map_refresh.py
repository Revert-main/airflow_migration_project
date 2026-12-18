#!/usr/bin/env python3
"""Refresh data/server_map.json -- port-first, PID only for selected ports.

Every side is listed from the cheap table (netstat / ss without -p). PIDs are
then resolved, and only for the selected ports: the bot-facing KEY_PORTS by
default, or whatever the caller names:

    .venv\\Scripts\\python.exe data\\server_map_refresh.py
    .venv\\Scripts\\python.exe data\\server_map_refresh.py 80 8788 8091

Windows half: netstat -ano -p tcp + one tasklist call for the selected pids.
WSL half:     wsl -d Ubuntu-26.04 -- ss -ltn, then ss -ltnp for selected ports.
Mint half:    paramiko SSH -> the same two ss calls.

Secrets (the Mint password) are NEVER written to the map and NEVER logged.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import re
import subprocess
import sys
from pathlib import Path

OUT = Path(__file__).with_name("server_map.json")
KEY_PORTS = {80, 443, 8022, 5000, 4096, 8788, 8091, 8092, 8097, 8193,
             5433, 6379, 2121, 2122, 2123, 2124}
WSL_UNITS = ["postgres", "airflow-api-server", "airflow-scheduler",
             "airflow-triggerer", "airflow-celery-worker"]
WSL_DISTRO = os.environ.get("WSL_DISTRO", "Ubuntu-26.04")

# Port -> what it serves, measured on this box 2026-12-13.
PORT_SERVICES = {
    80: "portal", 443: "portal https", 5000: "infinity-api", 8022: "mode-chat",
    8000: "control panel", 4095: "opencode alt", 4096: "opencode gateway",
    4097: "opencode dev", 4098: "opencode dev", 4099: "opencode dev",
    4196: "portal relay", 2121: "ftp control", 2122: "ftp passive",
    2123: "ftp tls", 2124: "ftp data", 5433: "postgres (WSL)",
    6379: "redis (WSL)", 8082: "wsl forward", 8090: "portal proxy",
    8091: "airflow api (WSL)", 8092: "localsync (WSL)", 8095: "code relay",
    8096: "public bridge", 8097: "screensys", 8098: "vscode0",
    8181: "llama.cpp", 8193: "duo-http", 8194: "duo extra", 8788: "whatisthis",
    8793: "airflow serve-logs", 8794: "airflow serve-logs", 11434: "ollama",
}


def parse_selection(argv) -> list[int]:
    """'80,8788' / ['80', '8788'] / '8000-8002' -> sorted unique ports."""
    out = set()
    for arg in argv:
        for part in str(arg).replace(';', ',').split(','):
            for token in part.split():
                if '-' in token:
                    lo_s, _, hi_s = token.partition('-')
                    if lo_s.isdigit() and hi_s.isdigit():
                        lo, hi = sorted((int(lo_s), int(hi_s)))
                        out.update(range(max(1, lo), min(65535, hi) + 1))
                elif token.isdigit():
                    port = int(token)
                    if 1 <= port <= 65535:
                        out.add(port)
    return sorted(out)


def run(cmd: list[str], timeout: int = 40) -> str:
    # A WSL/SSH call can hang. Never let one slow half abort the whole
    # snapshot -- an empty string degrades that half, not all three.
    try:
        return subprocess.run(cmd, capture_output=True, text=True,
                              timeout=timeout).stdout
    except subprocess.TimeoutExpired:
        return ""


def parse_netstat(text: str):
    """LISTENING rows only. Returns (rows, pid_by_port); pids stay internal."""
    rows, pid_by_port = [], {}
    for line in (text or "").splitlines():
        m = re.match(r"\s*TCP\s+(\S+):(\d+)\s+\S+\s+LISTENING\s+(\d+)", line)
        if not m:
            continue
        port = int(m.group(2))
        if port in pid_by_port:
            continue
        pid_by_port[port] = int(m.group(3))
        rows.append({"port": port, "addr": m.group(1)})
    return rows, pid_by_port


def parse_ss(text: str, with_pid: bool):
    """`ss -ltn[p]` rows -> [{port, addr, pid?, proc?}]."""
    rows = []
    seen = set()
    for line in (text or "").replace("\x00", "").splitlines():
        parts = line.split()
        if len(parts) < 4 or parts[0].upper() != "LISTEN":
            continue
        local = parts[3]
        cut = local.rfind(":")
        if cut < 0:
            continue
        try:
            port = int(local[cut + 1:])
        except ValueError:
            continue
        if port in seen:
            continue
        seen.add(port)
        row = {"port": port, "addr": local[:cut]}
        if with_pid:
            m = re.search(r"pid=(\d+)", line)
            if m:
                row["pid"] = int(m.group(1))
            nm = re.search(r'\(\("([^"]+)"', line)
            if nm:
                row["proc"] = nm.group(1)
        rows.append(row)
    return rows


def tasklist_names(pids) -> dict[int, str]:
    names: dict[int, str] = {}
    if not pids:
        return names
    for line in run(["tasklist", "/fo", "csv", "/nh"]).splitlines():
        parts = [x.strip('"') for x in line.split('","')]
        if len(parts) >= 2 and parts[1].isdigit() and int(parts[1]) in pids:
            names[int(parts[1])] = parts[0].replace(".exe", "")
    return names


def mark(rows, resolved, selected):
    """Attach pid/proc only to selected ports; everything else stays port-only."""
    for row in rows:
        row["service"] = PORT_SERVICES.get(row["port"], "")
        if row["port"] in selected and row["port"] in resolved:
            got = resolved[row["port"]]
            row["pid"] = got.get("pid", 0)
            row["proc"] = got.get("proc", "")
            row["pid_resolved"] = True
        else:
            row["pid"] = 0
            row["proc"] = ""
            row["pid_resolved"] = False
    return rows


def keep_ports(selected) -> set[int]:
    return set(KEY_PORTS) | set(selected)


def windows_half(selected) -> dict:
    text = run(["netstat", "-ano", "-p", "tcp"])
    all_rows, pid_by_port = parse_netstat(text)
    rows = [r for r in all_rows if r["port"] in keep_ports(selected)]
    wanted = {pid_by_port[p] for p in selected if p in pid_by_port}
    names = tasklist_names(wanted)
    resolved = {p: {"pid": pid_by_port[p],
                    "proc": names.get(pid_by_port[p], "") if pid_by_port[p] else ""}
                for p in selected if p in pid_by_port}
    return {"host": os.environ.get("COMPUTERNAME", "THIS-PC"),
            "measured_via": "netstat -ano -p tcp (listing) + tasklist (selected pids only)",
            "reachable": bool(all_rows),
            "listening_total": len(all_rows),
            "listeners": mark(rows, resolved, set(selected))}


def wsl_half(selected) -> dict:
    listing = run(["wsl", "-d", WSL_DISTRO, "-e", "bash", "-lc", "ss -ltn"], timeout=25)
    rows = parse_ss(listing, with_pid=False)
    resolved = {}
    wanted = [r["port"] for r in rows if r["port"] in selected]
    if wanted:
        pat = "|".join(str(p) for p in wanted)
        text = run(["wsl", "-d", WSL_DISTRO, "-e", "bash", "-lc",
                    "ss -ltnp 2>/dev/null | grep -E ':(%s)\\b'" % pat], timeout=25)
        resolved = {r["port"]: r for r in parse_ss(text, with_pid=True)}
    units = []
    # No listing means WSL did not answer: do not pay six more timeouts for
    # systemd unit pids on a distro that is not there.
    if listing.strip():
        for name in WSL_UNITS:
            script = (f's=$(systemctl is-active {name} 2>/dev/null); '
                      f'p=$(systemctl show -p MainPID --value {name} 2>/dev/null); '
                      f'echo "$s $p"')
            out = run(["wsl", "-d", WSL_DISTRO, "-e", "bash", "-lc", script],
                      timeout=25).strip()
            active, _, pid = out.partition(" ")
            units.append({"name": name, "active": active == "active",
                          "pid": int(pid) if pid.isdigit() else None})
        dag = run(["wsl", "-d", WSL_DISTRO, "-e", "bash", "-lc",
                   "systemctl --user is-active airflow-dag-processor 2>/dev/null"],
                  timeout=25).strip()
        units.append({"name": "airflow-dag-processor", "active": dag == "active",
                      "pid": None, "scope": "user unit"})
    result = {"distro": WSL_DISTRO,
              "measured_via": "ss -ltn inside wsl (listing) + ss -ltnp for selected ports",
              "reachable": bool(rows),
              "listening_total": len(rows),
              "units": units,
              "listeners": mark([r for r in rows if r["port"] in keep_ports(selected)],
                                resolved, set(selected))}
    if not rows:
        result["note"] = "wsl %s did not answer; no listener rows" % WSL_DISTRO
    return result


def mint_half(selected) -> dict:
    host = os.environ.get("MINT_HOST", "192.168.108.131")
    user = os.environ.get("MINT_USER", "mint")
    password = os.environ.get("MINT_PASS", "")
    result = {"host": host,
              "measured_via": "paramiko SSH -> ss -ltn (listing) + ss -ltnp for selected ports",
              "reachable": False, "listeners": [], "units": []}
    if not password:
        result["note"] = "MINT_PASS not supplied; Mint half not measured"
        return result
    try:
        import paramiko  # type: ignore
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        client.connect(host, port=22, username=user, password=password,
                       timeout=12, allow_agent=False, look_for_keys=False)

        def remote(cmd: str) -> str:
            _, stdout, _ = client.exec_command(cmd, timeout=25)
            return stdout.read().decode("utf-8", errors="replace")

        rows = parse_ss(remote("ss -ltn 2>/dev/null"), with_pid=False)
        resolved = {}
        wanted = [r["port"] for r in rows if r["port"] in selected]
        if wanted:
            pat = "|".join(str(p) for p in wanted)
            resolved = {r["port"]: r for r in parse_ss(
                remote("ss -ltnp 2>/dev/null | grep -E ':(%s)\\b'" % pat),
                with_pid=True)}
        units = []
        for u in ("ssh.service", "whatisthis-verify.service", "e2e-check.service"):
            text = remote(f"systemctl is-active {u} 2>/dev/null; "
                          f"systemctl show -p MainPID --value {u} 2>/dev/null")
            lines = [x.strip() for x in text.splitlines() if x.strip()]
            units.append({"name": u,
                          "active": bool(lines and lines[0] == "active"),
                          "pid": int(lines[1]) if len(lines) > 1 and lines[1].isdigit() else 0})
        mem = remote("free -m | awk '/Mem:/{print $2, $3, $7}'").split()
        result.update({"reachable": True, "units": units,
                       "listening_total": len(rows),
                       "listeners": mark([r for r in rows if r["port"] in keep_ports(selected)],
                                         resolved, set(selected))})
        if len(mem) == 3:
            result["mem_mb"] = {"total": int(mem[0]), "used": int(mem[1]),
                                "avail": int(mem[2])}
        client.close()
    except Exception as exc:
        result["note"] = f"{type(exc).__name__}: {exc}"[:160]
    return result


def main(argv=None) -> int:
    selected = parse_selection(argv if argv is not None else sys.argv[1:])
    selected = selected or sorted(KEY_PORTS)
    data = {
        "generated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "note": ("Port-first map: every listener is listed; pid is resolved only "
                 "for the selected ports. Refresh with data/server_map_refresh.py "
                 "[ports...]. No secrets stored here."),
        "selection": selected,
        "windows": windows_half(selected),
        "wsl": wsl_half(selected),
        "mint": mint_half(selected),
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT}  selected={selected}  "
          f"windows={data['windows']['listening_total']} listening  "
          f"wsl={data['wsl']['listening_total']} listening  "
          f"mint_reachable={data['mint']['reachable']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

# time: real 2026-12-16T04:04:06.128Z  |  warped 2026-12-16T04:04:30.721Z (+00:00:16.377)  |  5.0x  |  saved 16.377s  |  real 00:00:08.188  |  modelled 00:00:24.565  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
