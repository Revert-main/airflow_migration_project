#!/usr/bin/env python3
"""Audit pinned Python requirements against the public OSV database.

This is a read-only companion to ``npm audit``: the repository has four npm
lockfiles and one large pinned ``requirements.txt``. npm audit is clean after
the localtunnel axios override, but GitHub still reports high findings from a
default-branch scan. This tool shows which pinned packages currently have
HIGH/CRITICAL advisories and, where the advisory says so, the first fixed
version. It never edits a manifest or installs anything.

Usage:
    python tools/dependency_audit.py
    python tools/dependency_audit.py --json
    python tools/dependency_audit.py --requirements data/requirements.txt
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import re
import sys
import urllib.request
from pathlib import Path
from typing import Any

OSV_BATCH = "https://api.osv.dev/v1/querybatch"
OSV_VULN = "https://api.osv.dev/v1/vulns/"
PIN = re.compile(r"^\s*([A-Za-z0-9_.-]+)==([0-9][^\s;#]*)\s*$")
SEVERITIES = {"HIGH", "CRITICAL"}


def read_pins(path: Path) -> list[dict[str, str]]:
    pins = []
    for line in path.read_text(encoding="utf-8").splitlines():
        match = PIN.match(line)
        if match:
            pins.append({"name": match.group(1), "version": match.group(2)})
    return pins


def post_json(url: str, payload: dict[str, Any]) -> dict[str, Any]:
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"content-type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)


def get_json(url: str) -> dict[str, Any]:
    with urllib.request.urlopen(url, timeout=30) as response:
        return json.load(response)


def query_osv(pins: list[dict[str, str]]) -> list[tuple[dict[str, str], str]]:
    """Return (pin, advisory id) pairs; OSV accepts 100 queries per batch."""
    pairs: list[tuple[dict[str, str], str]] = []
    for start in range(0, len(pins), 100):
        batch = pins[start:start + 100]
        payload = {"queries": [
            {"package": {"name": p["name"], "ecosystem": "PyPI"}, "version": p["version"]}
            for p in batch
        ]}
        results = post_json(OSV_BATCH, payload).get("results", [])
        for pin, result in zip(batch, results):
            for vuln in result.get("vulns", []):
                pairs.append((pin, vuln["id"]))
    return pairs


def fetch_details(ids: list[str]) -> dict[str, dict[str, Any]]:
    def fetch(vid: str) -> tuple[str, dict[str, Any]]:
        try:
            return vid, get_json(OSV_VULN + vid)
        except Exception as exc:  # one unreachable advisory must not kill the report
            return vid, {"error": str(exc)}
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        return dict(pool.map(fetch, ids))


def fixed_versions(detail: dict[str, Any], name: str) -> list[str]:
    found = set()
    for affected in detail.get("affected", []):
        package = (affected.get("package") or {}).get("name", "")
        if package.lower().replace("_", "-") != name.lower().replace("_", "-"):
            continue
        for item in affected.get("ranges", []):
            for event in item.get("events", []):
                if event.get("fixed"):
                    found.add(event["fixed"])
    return sorted(found)


def audit(path: Path) -> dict[str, Any]:
    pins = read_pins(path)
    pairs = query_osv(pins)
    details = fetch_details(sorted({vid for _, vid in pairs}))
    findings: dict[tuple[str, str], dict[str, Any]] = {}
    for pin, vid in pairs:
        detail = details.get(vid, {})
        severity = str((detail.get("database_specific") or {}).get("severity", "")).upper()
        if severity not in SEVERITIES:
            continue
        key = (pin["name"], pin["version"])
        entry = findings.setdefault(key, {
            "package": pin["name"], "version": pin["version"],
            "severity": severity, "advisories": [], "fixed_versions": []
        })
        entry["advisories"].append(vid)
        for version in fixed_versions(detail, pin["name"]):
            if version not in entry["fixed_versions"]:
                entry["fixed_versions"].append(version)
    result = sorted(findings.values(), key=lambda e: (-len(e["advisories"]), e["package"]))
    return {
        "requirements": str(path), "pins": len(pins), "advisory_pairs": len(pairs),
        "high_packages": len(result), "findings": result
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--requirements", default="requirements.txt")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    path = Path(args.requirements).resolve()
    if not path.is_file():
        print("dependency_audit error: missing " + str(path), file=sys.stderr)
        return 2
    try:
        report = audit(path)
    except Exception as exc:  # network and schema failures are visible, not silent
        print("dependency_audit error: %s: %s" % (type(exc).__name__, exc), file=sys.stderr)
        return 3
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print("requirements=%s pins=%d advisory_pairs=%d high_packages=%d"
              % (report["requirements"], report["pins"], report["advisory_pairs"],
                 report["high_packages"]))
        for item in report["findings"]:
            print("  %s %s  %s  advisories=%d  fixed=%s"
                  % (item["package"], item["version"], item["severity"],
                     len(item["advisories"]),
                     ",".join(item["fixed_versions"][:4]) or "not published"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
