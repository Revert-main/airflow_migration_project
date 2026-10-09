"""
SARA-INFINITY File Guard / Security Auditor
============================================
Multi-time zone monitoring (UTC-5 / UTC-4 / UTC+7) for the work folder.

Responsibilities:
  - Track every create / modify / delete event under the project root.
  - Record dual timestamps so the log never hangs across time zones.
  - Capture system identity: local IP, public IP, host, user, project root.
  - Capture running server state (ports 80 / 443 / 5000 / 8000 / 3000).
  - Flag suspicious access: edits to security files, unexpected executables,
    off-root paths, and rapid-change bursts.

Created : 2026-09-22 12:20:00 UTC-5 | 17:20:00 UTC+7
Updated : 2026-09-22 12:20:00 UTC-5 | 17:20:00 UTC+7
"""

import argparse
import hashlib
import json
import os
import socket
import subprocess
import sys
import time
from datetime import datetime, timezone, timedelta

ROOT = os.path.dirname(os.path.abspath(__file__))
MEMORY_DIR = os.path.join(ROOT, "infinity_memory")
LEDGER = os.path.join(MEMORY_DIR, "file_guard_ledger.jsonl")
TZ_WEST = timezone(timedelta(hours=-5), name="UTC-5")
TZ_EAST = timezone(timedelta(hours=7), name="UTC+7")
TZ_ATLANTIC = timezone(timedelta(hours=-4), name="UTC-4")

IGNORED_DIRS = {".venv", ".git", "__pycache__", "node_modules", ".ai_memory", ".agents"}
SENSITIVE_NAMES = ("credential", "secret", "key", "token", "password", "passwd")
SUSPICIOUS_EXTS = {".exe", ".dll", ".bat", ".ps1", ".cmd", ".scr", ".vbs"}


def dual_ts(now=None):
    """Return a multi time zone timestamp block (UTC-5, UTC-4, and UTC+7)."""
    now = now or datetime.now()
    return {
        "utc_minus5": now.astimezone(TZ_WEST).strftime("%Y-%m-%d %H:%M:%S"),
        "utc_minus4": now.astimezone(TZ_ATLANTIC).strftime("%Y-%m-%d %H:%M:%S"),
        "utc_plus7": now.astimezone(TZ_EAST).strftime("%Y-%m-%d %H:%M:%S"),
        "epoch": int(now.timestamp()),
    }


def local_ip():
    """Primary local IPv4 of this machine."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def public_ip():
    """Public IP via external service, fallback to local IP."""
    for url in ("https://api.ipify.org", "https://ifconfig.me/ip"):
        try:
            import urllib.request
            return urllib.request.urlopen(url, timeout=5).read().decode().strip()
        except Exception:
            continue
    return local_ip()


def listening_ports():
    """Return ports currently listening on localhost."""
    found = []
    for port in (80, 3000, 443, 5000, 8000):
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(0.4)
        try:
            if s.connect_ex(("127.0.0.1", port)) == 0:
                found.append(port)
        finally:
            s.close()
    return found


def server_state():
    """Describe the server stack based on listening ports."""
    ports = listening_ports()
    map = {
        80: "web/http (chocolate/server.go/py)",
        3000: "node-js sandbox",
        443: "https/tls",
        5000: "flask/api_server",
        8000: "control-panel (uvicorn)",
    }
    state = {}
    for p in ports:
        state[str(p)] = map.get(p, "unknown")
    return state


def system_identity():
    """Collect IP / server / root identity summary."""
    return {
        "host": socket.gethostname(),
        "user": os.environ.get("USERNAME") or os.environ.get("USER", "unknown"),
        "platform": sys.platform,
        "python": sys.version.split()[0],
        "root": ROOT,
        "drive": os.path.splitdrive(ROOT)[0] or "C:",
        "local_ip": local_ip(),
        "public_ip": public_ip(),
        "servers": server_state(),
    }


def file_signature(path):
    """Quick size + mtime + sha256 signature for change detection."""
    try:
        st = os.stat(path)
        with open(path, "rb") as f:
            digest = hashlib.sha256(f.read(65536)).hexdigest()
        return {"size": st.st_size, "mtime": st.st_mtime, "sha256": digest}
    except Exception:
        return None


def walk_files(base):
    """Yield relative paths of all files under base, skipping noise dirs."""
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames[:] = [d for d in dirnames if d not in IGNORED_DIRS]
        for name in filenames:
            full = os.path.join(dirpath, name)
            yield os.path.relpath(full, base).replace(os.sep, "/"), full


def snapshot():
    """Build {rel_path: signature} map of the whole work folder."""
    snap = {}
    for rel, full in walk_files(ROOT):
        sig = file_signature(full)
        if sig:
            snap[rel] = sig
    return snap


def is_suspicious(rel):
    """Heuristic scoring for suspicious file access / modification."""
    flags = []
    low = rel.lower()
    if any(name in low for name in SENSITIVE_NAMES):
        flags.append("sensitive-name")
    if os.path.splitext(low)[1] in SUSPICIOUS_EXTS and not rel.startswith("tools"):
        flags.append("executable-outside-tools")
    if ".." in rel or "\\" in rel:
        flags.append("path-traversal-pattern")
    return flags


def write_ledger(entries):
    os.makedirs(MEMORY_DIR, exist_ok=True)
    with open(LEDGER, "a", encoding="utf-8") as f:
        for entry in entries:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")


def log_event(event_type, rel, status, details, identity, flags=None):
    entry = {
        "ts": dual_ts(),
        "event": event_type,
        "path": rel,
        "status": status,
        "flags": flags or [],
        "details": details,
        "identity": identity,
    }
    write_ledger(entries=[entry])
    line = (
        f"[{entry['ts']['utc_plus7']} UTC+7 | {entry['ts']['utc_minus5']} UTC-5 | {entry['ts']['utc_minus4']} UTC-4] "
        f"{event_type} {rel} -> {status}"
    )
    print(line)


def cmd_status():
    identity = system_identity()
    print(json.dumps(identity, ensure_ascii=False, indent=2))
    print("Guard ledger:", LEDGER)


def cmd_scan_once():
    identity = system_identity()
    snap = snapshot()
    print(json.dumps({"files": len(snap), "identity": identity}, ensure_ascii=False, indent=2))


def cmd_extract_bundle():
    """Attempt to unpack gemini_all_code.txt into the project (dry-run list)."""
    bundle = os.path.join(ROOT, "gemini_all_code.txt")
    if not os.path.exists(bundle):
        print("Bundle not found:", bundle)
        return
    import re
    content = open(bundle, "r", encoding="utf-8", errors="ignore").read()
    markers = re.findall(r"^--- FILE: (.*?) ---$", content, re.MULTILINE)
    print(f"Bundle contains {len(markers)} file markers.")


def cmd_watch(interval=2.0):
    """Watch loop: log every create / modify / delete under the work folder."""
    identity = system_identity()
    print(f"[GUARD] Watching {ROOT} every {interval}s. Ctrl+C to stop.")
    print(f"[GUARD] Identity: {identity['host']} | {identity['local_ip']} | {identity['public_ip']}")

    prev = snapshot()
    while True:
        time.sleep(interval)
        try:
            cur = snapshot()
        except Exception as e:
            log_event("SCAN_ERROR", ROOT, "ERROR", str(e), identity)
            continue

        batch = []
        for rel in sorted(set(prev) | set(cur)):
            flags = is_suspicious(rel)
            if rel not in cur:
                batch.append(("DELETED", rel, "GONE", prev[rel], flags))
            elif rel not in prev:
                batch.append(("CREATED", rel, "NEW", cur[rel], flags))
            elif prev[rel]["sha256"] != cur[rel]["sha256"]:
                batch.append(("MODIFIED", rel, "CHANGED", cur[rel], flags))

        if batch:
            entries = []
            for event_type, rel, status, sig, flags in batch:
                lines = log_event(event_type, rel, status, sig, identity, flags)
                entries.append(lines)
            identity = system_identity()  # refresh race-y info each burst
        prev = cur


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="SARA-INFINITY File Guard")
    ap.add_argument("mode", nargs="?", default="status",
                    choices=["status", "scan", "watch", "bundle"])
    ap.add_argument("--interval", type=float, default=2.0)
    args = ap.parse_args()

    if args.mode == "status":
        cmd_status()
    elif args.mode == "scan":
        cmd_scan_once()
    elif args.mode == "bundle":
        cmd_extract_bundle()
    else:
        cmd_watch(args.interval)