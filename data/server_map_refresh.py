#!/usr/bin/env python3
"""Refresh data/server_map.json with live PID + server data from BOTH sides.

Windows half: netstat -ano -p tcp + tasklist (no extra dependency).
WSL half:     `wsl -d Ubuntu-26.04 -- systemctl ...` and `ss -ltnp`.
Mint half:    paramiko SSH to the Mint VM, reading systemd + ss.

Secrets (the Mint password) are NEVER written to the map and NEVER logged.
Supply them through env MINT_HOST / MINT_USER / MINT_PASS; if MINT_PASS is
absent the Mint half is marked unreachable rather than guessed.

Usage:
    .venv\\Scripts\\python.exe data\\server_map_refresh.py
    $env:MINT_PASS='...'; .venv\\Scripts\\python.exe data\\server_map_refresh.py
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
KEY_PORTS = {80, 8022, 5000, 4096, 8788, 8091, 5433, 6379, 2121, 2122, 2123, 2124}
WSL_UNITS = ["postgres", "airflow-api-server", "airflow-scheduler",
             "airflow-triggerer", "airflow-celery-worker"]


def run(cmd: list[str], timeout: int = 40) -> str:
    # A WSL call can hang (VirtioProxy / systemd user bus). Never let one slow half
    # abort the whole snapshot -- an empty string degrades that half, not all three.
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout).stdout
    except subprocess.TimeoutExpired:
        return ""


def windows_half() -> dict:
    listeners: dict[int, tuple[str, str]] = {}
    for ln in run(["netstat", "-ano", "-p", "tcp"]).splitlines():
        m = re.match(r"\s*TCP\s+(\S+):(\d+)\s+\S+\s+LISTENING\s+(\d+)", ln)
        if m and int(m.group(2)) in KEY_PORTS:
            listeners.setdefault(int(m.group(2)), (m.group(1), m.group(3)))
    procs: dict[str, str] = {}
    for ln in run(["tasklist", "/fo", "csv", "/nh"]).splitlines():
        parts = [x.strip('"') for x in ln.split('","')]
        if len(parts) >= 2:
            procs[parts[1]] = parts[0]
    rows = []
    for port in sorted(listeners):
        addr, pid = listeners[port]
        rows.append({"port": port, "addr": addr, "pid": pid,
                     "proc": procs.get(pid, "?"), "service": ""})
    return {"host": os.environ.get("COMPUTERNAME", "THIS-PC"),
            "measured_via": "netstat -ano + tasklist on Windows host",
            "listeners": rows}


def wsl_half() -> dict:
    units = []
    for name in WSL_UNITS:
        script = (f's=$(systemctl is-active {name} 2>/dev/null); '
                  f'p=$(systemctl show -p MainPID --value {name} 2>/dev/null); '
                  f'echo "$s $p"')
        try:
            out = run(["wsl", "-d", "Ubuntu-26.04", "-e", "bash", "-lc", script], timeout=40).strip()
            active, _, pid = out.partition(" ")
            units.append({"name": name, "active": active == "active",
                          "pid": int(pid) if pid.isdigit() else None})
        except Exception as exc:
            units.append({"name": name, "active": False, "pid": None, "error": str(exc)[:80]})
    dag = run(["wsl", "-d", "Ubuntu-26.04", "-e", "bash", "-lc",
               "systemctl --user is-active airflow-dag-processor 2>/dev/null"], timeout=40).strip()
    units.append({"name": "airflow-dag-processor", "active": dag == "active",
                  "pid": None, "scope": "user unit"})
    return {"distro": "Ubuntu-26.04",
            "measured_via": "systemctl + ss inside wsl -d Ubuntu-26.04",
            "units": units}


def mint_half() -> dict:
    host = os.environ.get("MINT_HOST", "192.168.108.128")
    user = os.environ.get("MINT_USER", "mint")
    password = os.environ.get("MINT_PASS", "")
    result: dict = {"host": host, "measured_via": "paramiko SSH -> systemctl + ss",
                    "reachable": False}
    if not password:
        result["note"] = "MINT_PASS not supplied; Mint half not measured"
        return result
    try:
        import paramiko  # type: ignore
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        client.connect(host, port=22, username=user, password=password,
                       timeout=12, allow_agent=False, look_for_keys=False)
        cmd = ("for u in ssh.service whatisthis-verify.service e2e-check.service; do "
               'printf "%s %s %s\\n" "$u" "$(systemctl is-active $u 2>/dev/null)" '
               '"$(systemctl show -p MainPID --value $u 2>/dev/null)"; done; '
               'echo "--- SS ---"; ss -ltnp 2>/dev/null | grep -E ":22 |:80 |:8080 |:8081 |:8022 |:8085 |:8091 |:8092 |:8099 " | head -15')
        _, stdout, _ = client.exec_command(cmd, timeout=25)
        text = stdout.read().decode("utf-8", errors="replace")
        client.close()
        units, listeners = [], []
        section = "units"
        for ln in text.splitlines():
            if ln.startswith("--- SS ---"):
                section = "ss"
                continue
            if section == "units" and ln.strip():
                p = ln.split()
                if len(p) >= 2:
                    units.append({"name": p[0], "active": p[1] == "active",
                                  "pid": int(p[2]) if len(p) > 2 and p[2].isdigit() else 0})
            elif section == "ss" and "LISTEN" in ln:
                pm = re.search(r":(\d+)\s", ln)
                pidm = re.search(r"pid=(\d+)", ln)
                procm = re.search(r'\(\("([^"]+)"', ln)
                row = {"port": int(pm.group(1)) if pm else None}
                if pidm:
                    row["pid"] = int(pidm.group(1))
                if procm:
                    row["proc"] = procm.group(1)
                listeners.append(row)
        result.update({"reachable": True, "units": units, "listeners": listeners})
    except Exception as exc:
        result["error"] = f"{type(exc).__name__}: {exc}"[:160]
    return result


def main() -> int:
    data = {
        "generated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "note": "Live PID + server map for the two sides. No secrets stored here.",
        "windows": windows_half(),
        "wsl": wsl_half(),
        "mint": mint_half(),
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT}  windows={len(data['windows']['listeners'])} listeners  "
          f"wsl={len(data['wsl']['units'])} units  mint_reachable={data['mint']['reachable']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

# time: real 2026-12-11T07:27:44.900Z  |  warped 2026-12-11T07:27:46.399Z (+00:00:00.868)  |  5.0x  |  saved 0.868s  |  real 00:00:00.433  |  modelled 00:00:01.301  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
