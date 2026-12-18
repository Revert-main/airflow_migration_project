"""ip_link_sync - report (and optionally heal) live files pointing at a
Windows LAN IP this host no longer owns.

Why: the Windows Wi-Fi address moves between the permanent 192.168.1.23
and the DHCP lease (e.g. 192.168.1.44, see permanent_ip_guard). Files
that hard-code a LAN IP break when the address they name is not
assigned any more. The durable fixes live elsewhere (permanent/two-tier
addressing, code that reads infinity_memory/lan_ip.json at call time);
this tool is the safety net for the generated/state files that still
carry a literal host.

Safety rules (never lose a work file):
  * allowlist only - live config/state files, never logs, docs, *.bak-*
  * dry-run by default; --apply is explicit
  * --apply backs up every touched file to <file>.bak-ipchange-<stamp>
    first, writes a temp file in the same directory, then atomically
    replaces (os.replace) and re-reads to verify (json must re-parse)
  * an IP is "stale" only when it is not currently assigned to this
    host; the permanent .23 is fine whenever it is assigned

Usage:
  python data/ip_link_sync.py            # dry-run report (default)
  python data/ip_link_sync.py --apply    # heal allowlisted files
"""

from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import os
import re
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
LAN_IP_FILE = PROJECT_ROOT / "infinity_memory" / "lan_ip.json"

# Live config/state files only. History (docs), logs and backups are
# deliberately absent: rewriting them would destroy the record.
# browser_launch_dag.py is deliberately absent: it reads lan_ip.json at
# call time (2026-12-11) and its .23 literal is only the fallback.
ALLOWLIST = [
    PROJECT_ROOT / "AI_SESSION_STATE.json",
    PROJECT_ROOT / "dags" / "tool_lifecycle_support" / "dag_tool_manifest.json",
]

IP_RE = re.compile(r"\b192\.168\.1\.\d{1,3}\b")
ALWAYS_OK = {"127.0.0.1", "192.168.108.1"}  # loopback + VMnet8 host side


def assigned_ips() -> set[str]:
    """IPs this host owns right now, per the guard's committed state."""
    try:
        state = json.loads(LAN_IP_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise SystemExit(f"cannot read committed LAN state {LAN_IP_FILE}: {exc}")
    ips = set(ALWAYS_OK)
    for key in ("permanent", "current_ip", "lease_ip"):
        value = state.get(key)
        if isinstance(value, str) and value:
            ips.add(value)
    for addr in state.get("addresses") or []:
        if isinstance(addr, dict) and isinstance(addr.get("ip"), str):
            ips.add(addr["ip"])
    return ips


def scan(path: Path, ok: set[str]) -> list[tuple[int, str, str]]:
    """(line, stale_ip, line_text) for literals this host does not own."""
    hits: list[tuple[int, str, str]] = []
    try:
        lines = path.read_text(encoding="utf-8", errors="ignore").splitlines()
    except OSError as exc:
        print(f"  unreadable: {exc}")
        return hits
    for lineno, line in enumerate(lines, 1):
        for ip in IP_RE.findall(line):
            if ip not in ok:
                hits.append((lineno, ip, line.strip()[:120]))
    return hits


def heal(path: Path, ok: set[str], mapping: dict[str, str], stamp: str) -> bool:
    """Backup, rewrite allowlisted literals, atomic replace, verify."""
    text = path.read_text(encoding="utf-8")
    new = text
    for old, new_ip in mapping.items():
        new = new.replace(old, new_ip)
    if new == text:
        return False
    backup = path.with_name(f"{path.name}.bak-ipchange-{stamp}")
    backup.write_bytes(path.read_bytes())
    tmp = path.with_name(f".{path.name}.ipchange.tmp")
    tmp.write_text(new, encoding="utf-8")
    os.replace(tmp, path)  # atomic on same volume; backup already taken
    if path.suffix == ".json":
        json.loads(path.read_text(encoding="utf-8"))  # must re-parse
    digest = hashlib.sha1(new.encode("utf-8")).hexdigest()[:12]
    print(f"  healed -> sha1 {digest} (backup {backup.name})")
    return True


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--apply", action="store_true",
                    help="rewrite stale literals (dry-run is the default)")
    args = ap.parse_args()

    ok = assigned_ips()
    print(f"assigned/allowed LAN IPs: {sorted(ok)}")
    # Heal target: the permanent address when assigned, else current lease.
    try:
        state = json.loads(LAN_IP_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        state = {}
    target = state.get("current_ip") or state.get("permanent") or ""
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")

    stale_total = 0
    for path in ALLOWLIST:
        rel = path.relative_to(PROJECT_ROOT)
        if not path.exists():
            print(f"{rel}: MISSING (skipped)")
            continue
        hits = scan(path, ok)
        if not hits:
            print(f"{rel}: ok (no stale LAN IP)")
            continue
        stale_total += len(hits)
        print(f"{rel}: {len(hits)} stale reference(s)")
        for lineno, ip, text in hits:
            print(f"  line {lineno}: {ip} -> {target or '?'}  | {text}")
        if args.apply and target:
            mapping = {ip: target for _, ip, _ in hits}
            heal(path, ok, mapping, stamp)
    print(f"total stale: {stale_total}")
    if stale_total and not args.apply:
        print("dry-run only - re-run with --apply to heal (backs up first)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

# time: real 2026-12-16T04:04:05.953Z  |  warped 2026-12-16T04:04:30.196Z (+00:00:16.027)  |  5.0x  |  saved 16.027s  |  real 00:00:08.013  |  modelled 00:00:24.040  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
