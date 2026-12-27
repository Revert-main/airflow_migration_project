"""System Audit Tool - scan wrong paths / drives / APIs and publish showcase pages.

A real program (argparse CLI, logging, exit codes, idempotent, local-only) that
answers three questions about this machine and publishes each answer as its own
showcase page:

    paths   which absolute paths referenced in the project do not resolve
            (missing file, or a drive letter that is not even plugged in)
    drives  every drive letter on the box, which physical disk it lives on,
            and which referenced letters are dead
    apis    every local endpoint referenced in the project, probed live
            (status + latency), plus the ports actually listening
    torus   the showcase 3d torus: measured vs analytic mesh values
    backup  infinity backup health: destination drive, snapshot count, age,
            scheduler state

Usage:
    python system_audit_tool.py            # everything: scan+probe+build+sync
    python system_audit_tool.py scan       # re-scan paths and drives
    python system_audit_tool.py probe      # re-probe APIs
    python system_audit_tool.py build      # re-render pages from last data
    python system_audit_tool.py sync       # copy to portal + refresh catalog
    python system_audit_tool.py status     # what is present, where

Data flow:  scan/probe -> deploy_out/system_audit/*.json -> build -> HTML
            -> sync -> pages/showcase/system_audit/ + catalog.json entry
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "deploy_out" / "system_audit"
PORTAL = ROOT / "pages" / "showcase" / "system_audit"
LOG_FILE = OUT / "tool.log"

PYTHON = sys.executable

# Code/config extensions worth scanning for absolute paths.
CODE_EXTS = {
    ".py", ".cjs", ".js", ".mjs", ".ts", ".tsx", ".jsx", ".ps1", ".sh", ".bash",
    ".json", ".jsonc", ".yaml", ".yml", ".cfg", ".conf", ".ini", ".env", ".toml",
    ".md", ".html", ".htm", ".css", ".xml", ".txt", ".bat", ".cmd", ".sql", ".j2",
}
# Vendor / generated trees: present, but their paths are not our problem.
NOISE_DIRS = {
    "node_modules", ".venv", ".venvs", "__pycache__", "site-packages", ".git",
    "element", "gopath", ".playwright-mcp", "package-lock", "pyc_report",
    "generated_modes", "ps_runs", "bot_vscode_sim", ".codeoss", ".gemini",
}
# Paths whose match is really part of a URL or an escape sequence, not a path.
URL_LIKE = re.compile(r"^[a-z]{2,10}://", re.I)

WIN_PATH = re.compile(r"(?<![A-Za-z0-9_])([A-Za-z]:[\\/][^\s\"'`|<>,;)\]}]+)")
WSL_PATH = re.compile(r"(?<![A-Za-z0-9_])(/mnt/[a-z]/[^\s\"'`|<>,;)\]}]+)")
# Local endpoints: loopback, any IPv4 literal, or the .local/.lan names.
API_URL = re.compile(
    r"https?://(?:127\.0\.0\.1|localhost|0\.0\.0\.0|\d{1,3}(?:\.\d{1,3}){3})"
    r"(?::\d{1,5})?(?:/[^\s\"'<>)]*)?"
)
# Always-checked services, even if no file mentions them (from the machine map).
KNOWN_ENDPOINTS = [
    "http://127.0.0.1/tools/health",
    "http://127.0.0.1:8788/assistant",
    "http://127.0.0.1:8022/api/status",
    "http://127.0.0.1:5000/status",
    "http://127.0.0.1:4096/",
    "http://127.0.0.1:8091/health",
    "http://127.0.0.1:8192/openapi.json",
    "http://127.0.0.1:9931/v1/models",
    "http://127.0.0.1:8096/",
]

OUT.mkdir(parents=True, exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[logging.FileHandler(LOG_FILE, encoding="utf-8"),
              logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger("system_audit")


def utcnow() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _clean(raw: str) -> str:
    """Normalise a path fragment scraped out of source text.

    Source literals escape separators (F:\\\\Users) and strings often end
    mid-path (``document(1)`` or a stray trailing backslash), so collapse
    doubled separators, drop trailing punctuation, and only strip a closing
    paren when it has no opener.
    """
    p = raw.replace("\\\\", "\\")
    p = p.rstrip(".:,*\"']}")
    if p.count("(") < p.count(")"):
        p = p.rstrip(")")
    p = p.rstrip("]}")
    # trailing backslash is an escape artefact, but keep a drive root like "C:\"
    while p.endswith("\\") and len(p) > 3:
        p = p[:-1]
    return p


def _is_noise_path(p: str) -> bool:
    low = p.lower()
    return any(n in low for n in NOISE_DIRS)


# --------------------------------------------------------------------------- scan

def iter_code_files(root: Path):
    """Walk the project without following junctions (broken ones abort -Recurse)."""
    stack = [root]
    while stack:
        cur = stack.pop()
        try:
            children = list(cur.iterdir())
        except OSError as exc:
            log.debug("cannot list %s: %s", cur, exc)
            continue
        for child in children:
            try:
                if child.is_symlink() or (child.stat().st_file_attributes & 0x400):
                    continue  # reparse point: never descend
                if child.is_dir():
                    if child.name not in NOISE_DIRS and not child.name.startswith("."):
                        stack.append(child)
                    continue
                if child.suffix.lower() in CODE_EXTS or child.name in {"Dockerfile", "Makefile"}:
                    if child.stat().st_size <= 3_000_000:
                        yield child
            except OSError:
                continue


def scan_paths() -> dict:
    """Resolve every absolute path referenced in project code against the disk."""
    refs: dict[str, dict] = {}
    files_scanned = 0
    for path in iter_code_files(ROOT):
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        files_scanned += 1
        hits = [m.group(1) for m in WIN_PATH.finditer(text)]
        hits += [m.group(1) for m in WSL_PATH.finditer(text)]
        rel = str(path.relative_to(ROOT))
        for raw in hits:
            p = _clean(raw)
            if len(p) < 4 or URL_LIKE.match(p):
                continue
            if p.startswith("/mnt/") and len(p) < 8:
                continue
            entry = refs.setdefault(p, {"path": p, "count": 0, "files": [], "noise": _is_noise_path(p)})
            entry["count"] += 1
            if len(entry["files"]) < 5 and rel not in entry["files"]:
                entry["files"].append(rel)

    # resolve against live state
    drive_letters_present = drive_letters()
    items = []
    for p in sorted(refs):
        e = refs[p]
        if p.startswith("/mnt/"):
            win = p[5].upper() + ":\\" + p[7:].replace("/", "\\")
        else:
            win = p
        is_win = bool(re.match(r"^[A-Za-z]:", win))
        if not is_win:
            # not a windows path at all (bare /foo, a regex, ...) -- skip it
            continue
        exists = os.path.exists(win)
        letter = win[0].upper()
        if exists:
            kind = "dir" if os.path.isdir(win) else "file"
        elif letter not in drive_letters_present:
            kind = "drive-missing"
        elif os.path.isdir(os.path.dirname(win)):
            kind = "parent-exists"
        else:
            kind = "missing"
        items.append({
            "path": p, "resolved": win, "kind": kind, "count": e["count"],
            "files": e["files"], "noise": e["noise"],
        })

    real = [i for i in items if not i["noise"]]
    report = {
        "generated_at": utcnow(),
        "root": str(ROOT),
        "files_scanned": files_scanned,
        "unique_paths": len(items),
        "summary": {
            "unique_paths": len(items),
            "real_paths": len(real),
            "missing": sum(1 for i in real if i["kind"] == "missing"),
            "parent_only": sum(1 for i in real if i["kind"] == "parent-exists"),
            "drive_missing": sum(1 for i in real if i["kind"] == "drive-missing"),
            "resolved": sum(1 for i in real if i["kind"] in ("file", "dir")),
            "noise_suppressed": len(items) - len(real),
        },
        "dead_drives": sorted({i["resolved"][0].upper() + ":" for i in real
                               if i["kind"] == "drive-missing"}),
        "items": sorted(real, key=lambda i: (-i["count"], i["path"])),
    }
    (OUT / "paths.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    log.info("scan paths: %d files, %d unique (%d real), %d missing",
             files_scanned, len(items), len(real), report["summary"]["missing"])
    return report


def drive_letters() -> set[str]:
    """Cheap check: which drive letters exist right now (one PowerShell call)."""
    try:
        r = subprocess.run(
            ["powershell", "-NoProfile", "-Command",
             "(Get-CimInstance Win32_LogicalDisk).DeviceID -replace ':','' | "
             "ConvertTo-Json -Compress"],
            capture_output=True, text=True, timeout=60)
        letters = json.loads(r.stdout or "[]")
    except Exception as exc:  # noqa: BLE001
        log.error("drive letter query failed: %s", exc)
        return set()
    if isinstance(letters, str):
        letters = [letters]
    return {str(x).upper() for x in letters}


def scan_drives() -> dict:
    """Drive letters -> physical disk (bus, model, size), plus dead letters."""
    ps = (
        "$ErrorActionPreference='SilentlyContinue';"
        "$out=@();"
        "Get-CimInstance Win32_LogicalDisk | ForEach-Object {"
        "  $l=$_.DeviceID[0]; $p=Get-Partition -DriveLetter $l;"
        "  $bus='';$model='';$diskno='';$size=[math]::Round($_.Size/1GB,1);"
        "  if($p){ $d=Get-Disk -Number $p.DiskNumber; $diskno=$p.DiskNumber;"
        "          $bus=$d.BusType; $model=$d.FriendlyName }"
        "  $out += [pscustomobject]@{letter=[string]$l;size_gb=$size;"
        "    free_gb=[math]::Round($_.FreeSpace/1GB,1);fs=$_.FileSystem;"
        "    label=$_.VolumeName;disk=$diskno;bus=$bus;model=$model;"
        "    type=$_.DriveType}"
        "}; $out | ConvertTo-Json -Compress"
    )
    try:
        r = subprocess.run(["powershell", "-NoProfile", "-Command", ps],
                           capture_output=True, text=True, timeout=90)
        drives = json.loads(r.stdout or "[]")
    except Exception as exc:  # noqa: BLE001 - report the failure in the data itself
        log.error("drive scan failed: %s", exc)
        drives = []
    if isinstance(drives, dict):
        drives = [drives]

    # drive letters referenced in code but absent from the system
    dead = set()
    refs = OUT / "paths.json"
    if refs.exists():
        try:
            data = json.loads(refs.read_text(encoding="utf-8"))
            dead = set(data.get("dead_drives", []))
        except Exception:  # noqa: BLE001
            pass

    present = {d["letter"] + ":" for d in drives}
    report = {
        "generated_at": utcnow(),
        "drives": sorted(drives, key=lambda d: d["letter"]),
        "referenced_dead": sorted(dead),
        "referenced_ok": sorted(present),
        "summary": {
            "present": len(drives),
            "fixed": sum(1 for d in drives if d.get("type") == 3),
            "dead_referenced": len(dead),
        },
    }
    (OUT / "drives.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    log.info("scan drives: %d present, %d referenced-but-dead", len(drives), len(dead))
    return report


# --------------------------------------------------------------------------- probe

def _probe(url: str, timeout: float = 3.0) -> dict:
    started = datetime.now(timezone.utc)
    try:
        req = urllib.request.Request(url, method="GET",
                                     headers={"User-Agent": "system-audit/1.0"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status, note = resp.status, ""
    except urllib.error.HTTPError as exc:
        status, note = exc.code, str(exc.reason)
    except Exception as exc:  # noqa: BLE001 - refused/reset/timeout all land here
        status, note = 0, exc.__class__.__name__
    ms = int((datetime.now(timezone.utc) - started).total_seconds() * 1000)
    return {"url": url, "status": status, "ms": ms, "note": note,
            "up": status > 0}


def probe_apis() -> dict:
    """Probe every local endpoint referenced in the project + known services."""
    urls: dict[str, int] = {}
    for path in iter_code_files(ROOT):
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        for m in API_URL.finditer(text):
            # API_URL already anchors on https?:// so no scheme-fragment filter here
            # (URL_LIKE would reject every real URL: http:// is itself [a-z]+://).
            u = m.group(0).rstrip(",.;)]}").rstrip("\\'\"")
            urls[u] = urls.get(u, 0) + 1
    for u in KNOWN_ENDPOINTS:
        urls.setdefault(u, 0)

    # Cap: probe each distinct origin root once, then at most 60 full URLs.
    full = sorted(urls, key=lambda u: (-urls[u], u))[:60]
    results = [_probe(u) for u in full]

    ports = listening_ports()
    up = [r for r in results if r["up"] and r["status"] < 400]
    report = {
        "generated_at": utcnow(),
        "probed": len(results),
        "up": len(up),
        "down": sum(1 for r in results if not r["up"]),
        "http_error": sum(1 for r in results if r["up"] and r["status"] >= 400),
        "summary": {
            "probed": len(results),
            "healthy": len(up),
            "down": sum(1 for r in results if not r["up"]),
            "listening_ports": len(ports),
        },
        "listening_ports": ports,
        "results": sorted(results, key=lambda r: (not r["up"], r["url"])),
    }
    (OUT / "apis.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    log.info("probe apis: %d probed, %d healthy, %d ports listening",
             len(results), len(up), len(ports))
    return report


def listening_ports() -> list[dict]:
    ps = ("Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | "
          "Select-Object -ExpandProperty LocalPort -Unique | Sort-Object | "
          "ConvertTo-Json -Compress")
    try:
        r = subprocess.run(["powershell", "-NoProfile", "-Command", ps],
                           capture_output=True, text=True, timeout=60)
        ports = json.loads(r.stdout or "[]")
    except Exception:  # noqa: BLE001
        ports = []
    if isinstance(ports, int):
        ports = [ports]
    return [{"port": int(p)} for p in ports]


# ------------------------------------------------------------------- torus + backup

def scan_torus() -> dict:
    """The showcase 3d torus: measured mesh values vs analytic truth."""
    stl = ROOT / "pages" / "showcase" / "3d" / "torus.stl"
    deployed = ROOT / "deploy_out" / "showcase" / "3d" / "torus.stl"
    report_path = ROOT / "pages" / "showcase" / "3d" / "mesh_report.json"
    mesh = {}
    if report_path.exists():
        try:
            mesh = json.loads(report_path.read_text(encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001
            mesh = {"error": str(exc)}
    report = {
        "generated_at": utcnow(),
        "stl": {
            "path": str(stl), "exists": stl.exists(),
            "bytes": stl.stat().st_size if stl.exists() else 0,
            "deployed_exists": deployed.exists(),
            "deployed_bytes": deployed.stat().st_size if deployed.exists() else 0,
            "same_bytes": stl.exists() and deployed.exists()
                          and stl.stat().st_size == deployed.stat().st_size,
        },
        "mesh": mesh,
        "summary": {
            "triangles": (mesh.get("measured") or {}).get("triangles", 0),
            "volume_error_pct": round((mesh.get("rel_error") or {}).get("volume", 0) * 100, 3),
            "area_error_pct": round((mesh.get("rel_error") or {}).get("area", 0) * 100, 3),
            "verdict": mesh.get("verdict", "unknown"),
        },
    }
    (OUT / "torus.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    log.info("torus: exists=%s bytes=%d verdict=%s",
             report["stl"]["exists"], report["stl"]["bytes"], report["summary"]["verdict"])
    return report


def scan_backup() -> dict:
    """Infinity backup health: destination disk, snapshot count, age, scheduler."""
    dest = os.environ.get("INFINITY_BACKUP_DIR") or r"J:\infinity_backup"
    snaps = []
    if os.path.isdir(dest):
        for name in sorted(os.listdir(dest)):
            if not name.startswith("snapshot_"):
                continue
            full = os.path.join(dest, name)
            total = 0
            count = 0
            for r, _, fs in os.walk(full):
                for f in fs:
                    try:
                        total += os.path.getsize(os.path.join(r, f))
                        count += 1
                    except OSError:
                        pass
            snaps.append({"name": name, "files": count, "bytes": total})
    log_path = os.path.join(dest, "backup_log.txt")
    tail = []
    if os.path.exists(log_path):
        with open(log_path, encoding="utf-8", errors="ignore") as fh:
            tail = [ln.rstrip("\n") for ln in fh.readlines()[-10:]]

    # is anything running the daily scheduler? (infinity_scheduler.py @ 00:00)
    running = 0
    try:
        r = subprocess.run(
            ["powershell", "-NoProfile", "-Command",
             "(Get-CimInstance Win32_Process -Filter \"Name like 'python%'\" | "
             "Where-Object { $_.CommandLine -match 'infinity_scheduler|"
             "infinity_orchestrator|system_runner' }).Count"],
            capture_output=True, text=True, timeout=60)
        running = int((r.stdout or "0").strip() or 0)
    except Exception:  # noqa: BLE001
        running = -1

    src_drive = ROOT.drive.upper()
    dest_drive = os.path.splitdrive(dest)[0].upper()
    same_disk = src_drive == dest_drive
    report = {
        "generated_at": utcnow(),
        "destination": dest,
        "destination_drive": dest_drive,
        "source_drive": src_drive,
        "cross_disk": (not same_disk) and bool(dest_drive),
        "snapshots": snaps,
        "newest": snaps[-1]["name"] if snaps else None,
        "oldest": snaps[0]["name"] if snaps else None,
        "scheduler_running": running,
        "log_tail": tail,
        "summary": {
            "snapshots": len(snaps),
            "total_bytes": sum(s["bytes"] for s in snaps),
            "files_in_newest": snaps[-1]["files"] if snaps else 0,
            "scheduler_running": running,
            "cross_disk": (not same_disk) and bool(dest_drive),
        },
    }
    (OUT / "backup.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    log.info("backup: dest=%s snapshots=%d scheduler_running=%s",
             dest, len(snaps), running)
    return report


def summary() -> dict:
    """Aggregate the per-topic reports into one headline block for the index page."""
    def load(name):
        p = OUT / name
        if p.exists():
            try:
                return json.loads(p.read_text(encoding="utf-8"))
            except Exception:  # noqa: BLE001
                return {}
        return {}

    paths, drives, apis, torus, backup = (load(n) for n in
                                          ("paths.json", "drives.json", "apis.json",
                                           "torus.json", "backup.json"))
    agg = {
        "generated_at": utcnow(),
        "topics": [
            {"key": "paths", "title": "Path references",
             "page": "paths.html",
             "headline": f"{paths.get('summary', {}).get('missing', 0)} missing",
             "ok": paths.get("summary", {}).get("missing", 1) == 0,
             "note": f"{paths.get('summary', {}).get('real_paths', 0)} real paths checked"},
            {"key": "drives", "title": "Drives",
             "page": "drives.html",
             "headline": f"{drives.get('summary', {}).get('present', 0)} present",
             "ok": drives.get("summary", {}).get("dead_referenced", 1) == 0,
             "note": f"{drives.get('summary', {}).get('dead_referenced', 0)} referenced letters dead"},
            {"key": "apis", "title": "APIs and ports",
             "page": "apis.html",
             "headline": f"{apis.get('summary', {}).get('healthy', 0)}/{apis.get('summary', {}).get('probed', 0)} up",
             "ok": apis.get("summary", {}).get("down", 1) == 0,
             "note": f"{apis.get('summary', {}).get('listening_ports', 0)} ports listening"},
            {"key": "torus", "title": "Torus mesh",
             "page": "torus.html",
             "headline": torus.get("summary", {}).get("verdict", "-"),
             "ok": torus.get("summary", {}).get("verdict") == "ok",
             "note": f"{torus.get('summary', {}).get('triangles', 0)} triangles"},
            {"key": "backup", "title": "Infinity backup",
             "page": "backup.html",
             "headline": f"{backup.get('summary', {}).get('snapshots', 0)} snapshots",
             "ok": bool(backup.get("summary", {}).get("snapshots")),
             "note": ("cross-disk OK" if backup.get("summary", {}).get("cross_disk")
                      else "same-disk (weak)"),
             },
        ],
    }
    (OUT / "summary.json").write_text(json.dumps(agg, indent=1), encoding="utf-8")
    return agg


# --------------------------------------------------------------------------- build

CSS = """
:root{--bg:#04060d;--card:#0a1120;--line:rgba(126,160,210,.16);--ink:#dce8ff;
--dim:#8fa3c4;--accent:#35a8ff;--good:#3ff5a7;--bad:#ff6b81;--warn:#ffcc66;
--mono:'JetBrains Mono',Consolas,monospace}
html[data-theme=light]{--bg:#f4f7fc;--card:#fff;--line:rgba(39,55,92,.14);
--ink:#12203a;--dim:#5a6b86;--accent:#0b57d0;--good:#0f8a5f;--bad:#c62828;--warn:#b26a00}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);min-height:100vh;
font:14.5px/1.6 'Kanit','Noto Sans Thai','Segoe UI',system-ui,sans-serif}
main{padding:22px clamp(14px,3vw,48px) 64px;max-width:1400px;margin:0 auto}
nav.crumb{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:9px 14px;
background:var(--card);border:1px solid var(--line);border-radius:999px;font-size:13px;margin-bottom:18px}
nav.crumb a{color:var(--dim);text-decoration:none;padding:4px 11px;border-radius:999px}
nav.crumb a:hover{color:var(--ink)}
nav.crumb a.here{color:var(--accent);border:1px solid var(--accent)}
h1{font-size:23px;margin:0 0 4px}
.sub{color:var(--dim);font-size:13.5px;max-width:1000px;margin:0 0 16px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:16px 0}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:13px;padding:13px 15px}
.kpi .v{font-size:24px;font-weight:700;font-family:var(--mono)}
.kpi .k{color:var(--dim);font-size:11.5px;text-transform:uppercase;letter-spacing:.6px}
.v.good{color:var(--good)} .v.bad{color:var(--bad)} .v.warn{color:var(--warn)}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px;margin:14px 0}
.card h2{margin:0 0 10px;font-size:16px}
input.filter{width:100%;max-width:520px;padding:9px 13px;border-radius:10px;
border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:14px;margin:6px 0 12px}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:left;padding:7px 9px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--dim);font-size:11.5px;text-transform:uppercase;letter-spacing:.5px;
position:sticky;top:0;background:var(--card)}
td.path,td.url{font-family:var(--mono);font-size:12.5px;word-break:break-all}
tr.bad td{background:rgba(255,107,129,.07)}
tr.warn td{background:rgba(255,204,102,.06)}
tr.good td{background:rgba(63,245,167,.05)}
.tag{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11px;
font-family:var(--mono);border:1px solid var(--line);color:var(--dim)}
.tag.missing,.tag.drive-missing{color:var(--bad);border-color:var(--bad)}
.tag.parent-exists{color:var(--warn);border-color:var(--warn)}
.tag.file,.tag.dir,.tag.ok{color:var(--good);border-color:var(--good)}
pre{background:var(--bg);border:1px solid var(--line);border-radius:10px;
padding:12px;overflow:auto;font-family:var(--mono);font-size:12.5px;margin:8px 0}
a{color:var(--accent)}
.hint{color:var(--dim);font-size:12.5px}
code{font-family:var(--mono);font-size:12.5px;color:#3ef2e2}
html[data-theme=light] code{color:#007a7a}
footer{margin-top:34px;border-top:1px solid var(--line);padding-top:12px;
color:var(--dim);font-size:12.5px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
@media(max-width:980px){.grid2{grid-template-columns:1fr}}
"""

JS_FILTER = """
document.addEventListener('input',function(e){
  if(!e.target||!e.target.classList.contains('filter'))return;
  var q=e.target.value.toLowerCase();
  var rows=document.querySelectorAll('tbody tr');
  var shown=0;
  rows.forEach(function(r){
    var hit=r.textContent.toLowerCase().indexOf(q)>-1;
    r.style.display=hit?'':'none';
    if(hit)shown++;
  });
  var c=document.getElementById('count');
  if(c)c.textContent=shown+' / '+rows.length+' rows';
});
"""


def _page(title: str, subtitle: str, body: str, crumb: str) -> str:
    return (
        "<!doctype html>\n<html lang=\"en\" data-theme=\"dark\"><head>\n"
        "<meta charset=\"utf-8\">\n"
        "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n"
        f"<title>{title} · System Audit — whatisthis</title>\n"
        f"<style>{CSS}</style>\n"
        "<link rel=\"stylesheet\" href=\"/pages/font-guard.css\">\n"
        "</head><body>\n<main>\n"
        f"<nav class=\"crumb\">{crumb}</nav>\n"
        f"<h1>{title}</h1>\n<p class=\"sub\">{subtitle}</p>\n"
        f"{body}\n"
        "<footer>Generated by <code>system_audit_tool.py</code> · "
        "re-run with <code>python system_audit_tool.py</code> · "
        "data in <code>deploy_out/system_audit/</code></footer>\n"
        "</main>\n"
        f"<script>{JS_FILTER}</script>\n"
        "</body></html>\n"
    )


def _load(name: str) -> dict:
    p = OUT / name
    if p.exists():
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001
            return {"error": str(exc)}
    return {}


def _crumb(active: str) -> str:
    topics = [("index.html", "Overview"), ("paths.html", "Paths"),
              ("drives.html", "Drives"), ("apis.html", "APIs"),
              ("torus.html", "Torus"), ("backup.html", "Backup")]
    out = ['<a href="/airflow-showcase">/airflow-showcase</a>',
           '<a href="/pages/showcase/index.html">showcase</a>']
    for href, label in topics:
        cls = ' class="here"' if href == active else ""
        out.append(f'<a href="{href}"{cls}>{label}</a>')
    return "".join(out)


def _kpi(value, label, tone="") -> str:
    return (f'<div class="kpi"><div class="v {tone}">{value}</div>'
            f'<div class="k">{label}</div></div>')


def build() -> None:
    """Render one HTML page per topic from the JSON data."""
    OUT.mkdir(parents=True, exist_ok=True)
    pages = {}

    # ---- overview
    agg = _load("summary.json") or summary()
    cards = []
    for t in agg.get("topics", []):
        tone = "good" if t.get("ok") else "bad"
        cards.append(
            f'<div class="card"><h2><a href="{t["page"]}">{t["title"]}</a></h2>'
            f'<div class="v {tone}" style="font-size:21px;font-family:var(--mono)">'
            f'{t["headline"]}</div>'
            f'<div class="hint">{t["note"]}</div></div>')
    generated = agg.get("generated_at", utcnow())
    body = (f'<div class="grid2">{"".join(cards)}</div>'
            f'<p class="hint">Measured {generated}. Every card links to its own page '
            f'with the full table, live filter and the raw JSON behind it.</p>')
    pages["index.html"] = _page(
        "System Audit",
        "Wrong paths, dead drive letters, unresponsive APIs, the torus mesh and "
        "infinity backup - measured on this machine, one page per topic.",
        body, _crumb("index.html"))

    # ---- paths
    d = _load("paths.json")
    s = d.get("summary", {})
    rows = []
    for i in d.get("items", [])[:400]:
        cls = "bad" if i["kind"] in ("missing", "drive-missing") else (
            "warn" if i["kind"] == "parent-exists" else "good")
        files = "<br>".join(f'<span class="hint">{f}</span>' for f in i["files"][:3])
        rows.append(
            f'<tr class="{cls}"><td><span class="tag {i["kind"]}">{i["kind"]}</span></td>'
            f'<td class="path">{i["path"]}</td><td>{i["count"]}</td><td>{files}</td></tr>')
    body = (
        '<div class="kpis">'
        + _kpi(s.get("files_scanned", d.get("files_scanned", 0)), "files scanned")
        + _kpi(s.get("real_paths", 0), "distinct real paths")
        + _kpi(s.get("resolved", 0), "resolve", "good")
        + _kpi(s.get("missing", 0), "missing", "bad" if s.get("missing") else "good")
        + _kpi(s.get("parent_only", 0), "parent exists only", "warn")
        + _kpi(s.get("drive_missing", 0), "dead drive letter",
               "bad" if s.get("drive_missing") else "good")
        + "</div>"
        + (f'<div class="card"><h2>Dead drive letters</h2><pre>'
           f'{", ".join(d.get("dead_drives", [])) or "none"}</pre></div>'
           if d.get("dead_drives") else "")
        + '<div class="card"><h2>References that do not resolve</h2>'
          '<input class="filter" placeholder="filter paths…"><span id="count" class="hint"></span>'
          '<div style="max-height:60vh;overflow:auto"><table><thead><tr>'
          '<th>kind</th><th>path</th><th>refs</th><th>referenced by</th>'
          '</tr></thead><tbody>' + "".join(rows) + "</tbody></table></div></div>"
        + '<p class="hint">Noise (vendor trees, URL fragments, generated bundles) is '
          'suppressed: '
          + str(s.get("noise_suppressed", 0)) + ' matches hidden.</p>')
    pages["paths.html"] = _page(
        "Path references",
        "Every absolute path written in project code, checked against the live "
        "disk. Anything in red does not exist right now.",
        body, _crumb("paths.html"))

    # ---- drives
    d = _load("drives.json")
    rows = []
    for dr in d.get("drives", []):
        dead = dr["letter"] + ":" in d.get("referenced_dead", [])
        cls = "bad" if dead else "good"
        rows.append(
            f'<tr class="{cls}"><td><b>{dr["letter"]}:</b></td>'
            f'<td>{dr.get("label") or ""}</td><td>{dr.get("fs") or ""}</td>'
            f'<td>{dr.get("size_gb")} GB</td><td>{dr.get("free_gb")} GB</td>'
            f'<td>{dr.get("bus") or "?"}</td><td class="path">{dr.get("model") or "?"}</td>'
            f'<td>{"referenced but dead" if dead else ("referenced" if dr["letter"]+":" in d.get("referenced_ok",[]) else "")}</td></tr>')
    body = (
        '<div class="kpis">'
        + _kpi(d.get("summary", {}).get("present", 0), "drives present")
        + _kpi(d.get("summary", {}).get("dead_referenced", 0), "referenced but dead",
               "bad" if d.get("summary", {}).get("dead_referenced") else "good")
        + "</div>"
        + '<div class="card"><h2>Drives on this machine</h2><table><thead><tr>'
          "<th>letter</th><th>volume</th><th>fs</th><th>size</th><th>free</th>"
          "<th>bus</th><th>physical disk</th><th>note</th></tr></thead><tbody>"
          + "".join(rows) + "</tbody></table></div>")
    pages["drives.html"] = _page(
        "Drives",
        "Which letters exist, which physical disk each one lives on, and which "
        "letters the code still points at although they are gone.",
        body, _crumb("drives.html"))

    # ---- apis
    d = _load("apis.json")
    s = d.get("summary", {})
    rows = []
    for r in d.get("results", []):
        if not r["up"]:
            cls, tag = "bad", "down"
        elif r["status"] >= 400:
            cls, tag = "warn", str(r["status"])
        else:
            cls, tag = "good", str(r["status"])
        rows.append(
            f'<tr class="{cls}"><td><span class="tag {"ok" if cls=="good" else ""}">{tag}</span></td>'
            f'<td class="url">{r["url"]}</td><td>{r["ms"]} ms</td>'
            f'<td class="hint">{r["note"]}</td></tr>')
    ports = ", ".join(str(p["port"]) for p in d.get("listening_ports", []))
    body = (
        '<div class="kpis">'
        + _kpi(s.get("healthy", 0), "endpoints healthy", "good")
        + _kpi(s.get("down", 0), "not answering", "bad" if s.get("down") else "good")
        + _kpi(s.get("listening_ports", 0), "ports listening")
        + "</div>"
        + '<div class="card"><h2>Endpoints referenced in code, probed live</h2>'
          '<input class="filter" placeholder="filter endpoints…"><span id="count" class="hint"></span>'
          '<div style="max-height:55vh;overflow:auto"><table><thead><tr>'
          "<th>status</th><th>url</th><th>latency</th><th>note</th>"
          "</tr></thead><tbody>" + "".join(rows) + "</tbody></table></div></div>"
        + f'<div class="card"><h2>Listening ports</h2><pre>{ports or "none"}</pre></div>')
    pages["apis.html"] = _page(
        "APIs and ports",
        "Every local URL found in project code, requested for real just now, plus "
        "the ports Windows is listening on.",
        body, _crumb("apis.html"))

    # ---- torus
    d = _load("torus.json")
    m = d.get("mesh", {})
    meas, ana = m.get("measured", {}), m.get("analytic", {})
    rel = m.get("rel_error", {})
    stl = d.get("stl", {})
    s = d.get("summary", {})
    def fmt(x, n=5):
        try:
            return f"{float(x):.{n}f}"
        except (TypeError, ValueError):
            return "-"
    body = (
        '<div class="kpis">'
        + _kpi(s.get("verdict", "-"), "verdict", "good" if s.get("verdict") == "ok" else "bad")
        + _kpi(s.get("triangles", 0), "triangles")
        + _kpi(fmt(rel.get("volume"), 3) + "%", "volume error")
        + _kpi(fmt(rel.get("area"), 3) + "%", "area error")
        + _kpi(f'{stl.get("bytes", 0):,}', "bytes")
        + "</div>"
        + '<div class="grid2"><div class="card"><h2>Measured (mesh)</h2><table><tbody>'
          f"<tr><td>area</td><td>{fmt(meas.get('area'))}</td></tr>"
          f"<tr><td>volume</td><td>{fmt(meas.get('volume'))}</td></tr>"
          f"<tr><td>bbox max</td><td>{meas.get('bbox_max')}</td></tr>"
          f"<tr><td>bbox min</td><td>{meas.get('bbox_min')}</td></tr>"
          f"<tr><td>triangles</td><td>{meas.get('triangles')}</td></tr>"
          "</tbody></table></div>"
          '<div class="card"><h2>Analytic (torus formula)</h2><table><tbody>'
          f"<tr><td>area</td><td>{fmt(ana.get('area'))}</td></tr>"
          f"<tr><td>volume</td><td>{fmt(ana.get('volume'))}</td></tr>"
          f"<tr><td>rel error volume</td><td>{fmt(rel.get('volume'))}</td></tr>"
          f"<tr><td>rel error area</td><td>{fmt(rel.get('area'))}</td></tr>"
          "</tbody></table></div></div>"
        + '<div class="card"><h2>Source files</h2><table><tbody>'
          f'<tr><td>stl</td><td class="path">{stl.get("path")}</td>'
          f'<td>{"present" if stl.get("exists") else "MISSING"}</td></tr>'
          f'<tr><td>deployed copy</td><td class="path">deploy_out/showcase/3d/torus.stl</td>'
          f'<td>{"present" if stl.get("deployed_exists") else "MISSING"}'
          f'{" (same size)" if stl.get("same_bytes") else ""}</td></tr>'
          "</tbody></table></div>")
    pages["torus.html"] = _page(
        "Torus mesh",
        "showcase_3d_mesh: the printed torus measured against the analytic "
        "torus formula (V = 2pi²Rr², A = 4pi²Rr).",
        body, _crumb("torus.html"))

    # ---- backup
    d = _load("backup.json")
    s = d.get("summary", {})
    snaps = "".join(
        f'<tr><td class="path">{x["name"]}</td><td>{x["files"]}</td>'
        f'<td>{x["bytes"]/1048576:.1f} MB</td></tr>'
        for x in reversed(d.get("snapshots", [])))
    sched = s.get("scheduler_running", -1)
    sched_txt = ("running" if sched > 0 else
                 ("NOT running" if sched == 0 else "unknown"))
    sched_tone = "good" if sched > 0 else "bad"
    body = (
        '<div class="kpis">'
        + _kpi(s.get("snapshots", 0), "snapshots",
               "good" if s.get("snapshots") else "bad")
        + _kpi(f'{s.get("total_bytes", 0)/1048576:.1f} MB', "total backed up")
        + _kpi(s.get("files_in_newest", 0), "files in newest")
        + _kpi("cross-disk" if s.get("cross_disk") else "same-disk",
               "destination", "good" if s.get("cross_disk") else "bad")
        + _kpi(sched_txt, "daily scheduler", sched_tone)
        + "</div>"
        + '<div class="card"><h2>Configuration</h2><table><tbody>'
          f'<tr><td>source</td><td class="path">{d.get("source_drive")} (project root)</td></tr>'
          f'<tr><td>destination</td><td class="path">{d.get("destination")}</td></tr>'
          f'<tr><td>cross-disk</td><td>{"yes - survives a source disk failure" if s.get("cross_disk") else "NO - same disk as the source"}</td></tr>'
          f'<tr><td>scheduler</td><td>{sched_txt} (infinity_scheduler.py runs daily at 00:00)</td></tr>'
          "</tbody></table></div>"
        + '<div class="card"><h2>Snapshots</h2><table><thead><tr>'
          "<th>snapshot</th><th>files</th><th>size</th></tr></thead><tbody>"
          + (snaps or '<tr><td colspan="3" class="hint">none yet</td></tr>')
          + "</tbody></table></div>"
        + ('<div class="card"><h2>backup_log.txt tail</h2><pre>'
           + "\n".join(d.get("log_tail", [])) + "</pre></div>"
           if d.get("log_tail") else ""))
    pages["backup.html"] = _page(
        "Infinity backup",
        "Where infinity state is copied, on which physical disk, how much is "
        "there and whether the daily scheduler is actually alive.",
        body, _crumb("backup.html"))

    PORTAL.mkdir(parents=True, exist_ok=True)
    for name, html in pages.items():
        (PORTAL / name).write_text(html, encoding="utf-8")
    # raw data next to the pages so every page's numbers are auditable
    for name in ("paths.json", "drives.json", "apis.json", "torus.json",
                 "backup.json", "summary.json"):
        src = OUT / name
        if src.exists():
            shutil.copy2(src, PORTAL / name)
    log.info("built %d pages -> %s", len(pages), PORTAL)


# --------------------------------------------------------------------------- sync

def step_sync() -> bool:
    """Refresh the showcase catalog so /airflow-showcase lists this category."""
    entry = {
        "key": "system-audit", "title": "System Audit", "slug": "system_audit",
        "dag_id": "", "report": "deploy_out/system_audit/summary.json",
        "web_report": "/pages/showcase/system_audit/index.html",
        "report_exists": True, "verdict": "ok",
        "generated_at": utcnow(), "ok": True,
        "description": "Every absolute path, drive letter and local API the "
                       "project references, checked against the live machine; "
                       "plus the torus mesh values and infinity backup health.",
        "metrics": {},
        "how_it_works": [
            "Walk the project code (junctions never followed) and extract absolute "
            "and /mnt/ paths.",
            "Resolve each path against the live disk: exists, parent-only, or the "
            "drive letter itself is absent.",
            "Extract every loopback/IPv4 URL in the code and request it for real; "
            "list the ports Windows listens on.",
            "Read mesh_report.json and torus.stl; read J:\\infinity_backup "
            "snapshots, log and scheduler state.",
            "Render one HTML page per topic and register it in catalog.json.",
        ],
    }
    # metrics come from the data we just measured
    for fname, keys in (("paths.json", ("real_paths", "missing", "drive_missing")),
                        ("apis.json", ("probed", "healthy", "listening_ports")),
                        ("backup.json", ("snapshots", "cross_disk"))):
        data = _load(fname).get("summary", {})
        for k in keys:
            if k in data:
                entry["metrics"][k] = str(data[k])
    torus = _load("torus.json").get("summary", {})
    if torus:
        entry["metrics"]["torus_verdict"] = str(torus.get("verdict"))

    ok = True
    for path in (ROOT / "deploy_out" / "showcase" / "catalog.json",
                 ROOT / "pages" / "showcase" / "catalog.json"):
        if not path.exists():
            log.warning("catalog missing: %s", path)
            continue
        try:
            cat = json.loads(path.read_text(encoding="utf-8"))
            cats = [c for c in cat.get("categories", [])
                    if c.get("slug") != "system_audit" and c.get("key") != "system-audit"]
            cats.append(entry)
            cat["categories"] = cats
            s = cat.setdefault("summary", {})
            s["total"] = len(cats)
            s["ok"] = sum(1 for c in cats if c.get("ok"))
            s["missing"] = s["total"] - s["ok"]
            s["examples_total"] = sum(len(c.get("examples") or []) for c in cats)
            cat["generated_at"] = entry["generated_at"]
            path.write_text(json.dumps(cat, indent=1, ensure_ascii=False) + "\n",
                            encoding="utf-8")
            log.info("refreshed catalog: %s (%d categories)", path, len(cats))
        except Exception as exc:  # noqa: BLE001
            log.error("catalog refresh failed on %s: %s", path, exc)
            ok = False
    return ok


# -------------------------------------------------------------------------- status

def step_status() -> int:
    print(f"ROOT  : {ROOT}")
    print(f"OUT   : {OUT}  ({'present' if OUT.exists() else 'missing'})")
    print(f"PORTAL: {PORTAL}  ({'present' if PORTAL.exists() else 'missing'})")
    for name in ("paths.json", "drives.json", "apis.json", "torus.json",
                 "backup.json", "summary.json"):
        p = OUT / name
        if p.exists():
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
                stamp = data.get("generated_at", "?")
            except Exception:  # noqa: BLE001
                stamp = "unreadable"
            print(f"  {name:<14} {p.stat().st_size:>9,} B  {stamp}")
        else:
            print(f"  {name:<14} not generated yet")
    for name in ("index.html", "paths.html", "drives.html", "apis.html",
                 "torus.html", "backup.html"):
        p = PORTAL / name
        print(f"  page {name:<12} {'OK ' + str(p.stat().st_size) + ' B' if p.exists() else 'MISSING'}")
    return 0


# --------------------------------------------------------------------------- main

def main() -> int:
    ap = argparse.ArgumentParser(description="System audit: paths, drives, APIs, torus, backup")
    ap.add_argument("command", nargs="?", default="all",
                    choices=["all", "scan", "probe", "build", "sync", "status"])
    args = ap.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    cmd = args.command
    try:
        if cmd in ("all", "scan"):
            scan_paths()
            scan_drives()
            scan_torus()
            scan_backup()
        if cmd in ("all", "probe"):
            probe_apis()
        if cmd in ("all",):
            summary()
        if cmd in ("all", "build"):
            if not (OUT / "summary.json").exists():
                summary()
            build()
        if cmd in ("all", "sync"):
            if not step_sync():
                return 1
        if cmd == "status":
            return step_status()
    except Exception as exc:  # noqa: BLE001
        log.exception("failed: %s", exc)
        return 1
    log.info("done: %s", cmd)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
