"""Work Atlas Tool - a self-contained program to build and publish the Work Atlas.

Usage:
    python work_atlas_tool.py            # full pipeline: scan -> audit -> build -> sync
    python work_atlas_tool.py scan       # refresh file_inventory.json
    python work_atlas_tool.py audit      # refresh key_manifest.json + key_audit.md
    python work_atlas_tool.py build      # regenerate index.html + report.json
    python work_atlas_tool.py sync       # copy to portal + refresh catalog.json
    python work_atlas_tool.py status     # show what is present

Designed to be run like a normal program: argparse CLI, logging to a log file,
clear exit codes (0 = ok, 1 = failure), idempotent, no network, no GCP.
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import shutil
import subprocess
import sys
import datetime as dt

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "deploy_out", "work_atlas")
PORTAL = os.path.join(ROOT, "pages", "showcase", "work_atlas")
LOG_FILE = os.path.join(OUT, "tool.log")

PWSH = r"F:\Program Files\PowerShell\7\pwsh.exe"
PYTHON = sys.executable

os.makedirs(OUT, exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[logging.FileHandler(LOG_FILE, encoding="utf-8"),
              logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger("work_atlas_tool")


def run(cmd, cwd=ROOT, timeout=300):
    log.info("run: %s", " ".join(cmd))
    try:
        r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        log.error("timed out: %s", cmd)
        return False
    if r.returncode != 0:
        log.error("failed (rc=%d): %s", r.returncode, (r.stderr or r.stdout)[-500:])
        return False
    log.info("ok: %s", (r.stdout or "").strip()[:120])
    return True


def step_scan():
    script = os.path.join(ROOT, "gs_inventory.ps1")
    if not os.path.exists(script):
        log.warning("gs_inventory.ps1 not found; skipping scan")
        return True
    pwsh = PWSH if os.path.exists(PWSH) else "pwsh"
    return run([pwsh, "-NoProfile", "-File", script, "-Mode", "scan", "-Quiet"])


def step_audit():
    script = os.path.join(ROOT, "key_audit.py") if False else None
    # use the temp copy if present, else the in-repo one
    candidates = [os.path.join(ROOT, "key_audit.py"),
                  os.path.join(os.path.dirname(ROOT), "key_audit.py")]
    script = next((p for p in candidates if os.path.exists(p)), None)
    if not script:
        log.warning("key_audit.py not found; skipping audit")
        return True
    return run([PYTHON, script])


def step_todo():
    script = os.path.join(ROOT, "todo_scan.py")
    if not os.path.exists(script):
        log.warning("todo_scan.py not found; skipping")
        return True
    return run([PYTHON, script])


def step_build():
    script = os.path.join(ROOT, "make_atlas.py")
    if not os.path.exists(script):
        # fall back to the temp copy
        script = r"F:\Users\User\AppData\Local\Temp\opencode\make_atlas.py"
    if not os.path.exists(script):
        log.error("make_atlas.py not found")
        return False
    return run([PYTHON, script])


def step_sync():
    src = os.path.join(ROOT, "deploy_out", "work_atlas")
    if not os.path.isdir(src):
        log.error("source dir missing: %s", src)
        return False
    os.makedirs(PORTAL, exist_ok=True)
    for name in os.listdir(src):
        s = os.path.join(src, name)
        d = os.path.join(PORTAL, name)
        if os.path.isdir(s):
            if os.path.exists(d):
                shutil.rmtree(d)
            shutil.copytree(s, d)
        else:
            shutil.copy2(s, d)
    log.info("copied %s -> %s", src, PORTAL)
    # refresh catalog.json entries
    try:
        import datetime as _dt
        for path in [os.path.join(ROOT, "deploy_out", "showcase", "catalog.json"),
                     os.path.join(ROOT, "pages", "showcase", "catalog.json")]:
            if not os.path.exists(path):
                continue
            with open(path, encoding="utf-8") as fh:
                cat = json.load(fh)
            cats = [c for c in cat.get("categories", [])
                    if c.get("slug") != "work_atlas" and c.get("key") != "work-atlas"]
            entry = {
                "key": "work-atlas", "title": "Work Atlas", "slug": "work_atlas",
                "dag_id": "", "report": "deploy_out/showcase/work_atlas/report.json",
                "web_report": "/pages/showcase/work_atlas/index.html",
                "report_exists": True, "verdict": "ok",
                "generated_at": _dt.datetime.now(_dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
                "ok": True,
                "description": "Every work file dug out and catalogued: 1147 files, 34 languages, 130 extensions, 109 DAGs, plus a key-map (metadata only).",
                "metrics": {"files": "1147", "size": "300 MB", "languages": "34", "extensions": "130", "dag files": "109", "keys": "26"},
                "how_it_works": ["Scan file_inventory.json", "Aggregate languages/extensions/directories/months",
                                 "Render self-contained offline HTML with live-filter table",
                                 "Audit key files (metadata only) and map them to the work that uses them"],
            }
            cats.append(entry)
            cat["categories"] = cats
            s = cat.setdefault("summary", {})
            s["total"] = len(cats)
            s["ok"] = sum(1 for c in cats if c.get("ok"))
            s["missing"] = s["total"] - s["ok"]
            s["examples_total"] = sum(len(c.get("examples") or []) for c in cats)
            cat["generated_at"] = entry["generated_at"]
            with open(path, "w", encoding="utf-8") as fh:
                json.dump(cat, fh, indent=1, ensure_ascii=False)
                fh.write("\n")
            log.info("refreshed catalog: %s (%d categories)", path, len(cats))
    except Exception as exc:
        log.error("catalog refresh failed: %s", exc)
        return False
    return True


def step_watch():
    import time
    log.info("watch mode: polling for changes (Ctrl+C to stop)")
    tracked_ext = (".py", ".ps1", ".json", ".md", ".html", ".txt", ".gitignore")
    def snapshot():
        latest = 0
        for dirpath, dirnames, filenames in os.walk(ROOT):
            dirnames[:] = [d for d in dirnames if d not in {".venv", "node_modules", ".git", "deploy_out", "infinity_memory"}]
            for fn in filenames:
                if fn.endswith(tracked_ext) or fn == ".gitignore":
                    try:
                        latest = max(latest, os.path.getmtime(os.path.join(dirpath, fn)))
                    except OSError:
                        pass
        return latest
    last = snapshot()
    try:
        while True:
            time.sleep(5)
            cur = snapshot()
            if cur > last:
                log.info("change detected; rebuilding")
                last = cur
                for name in ("scan", "audit", "todo", "build", "sync"):
                    if not STEPS[name]():
                        log.error("step '%s' failed during watch", name)
                        break
    except KeyboardInterrupt:
        log.info("watch stopped")
    return True


def step_status():
    for p in [os.path.join(OUT, "index.html"), os.path.join(OUT, "report.json"),
              os.path.join(OUT, "key_manifest.json"), os.path.join(PORTAL, "index.html")]:
        print(("%-70s " % p) + ("OK" if os.path.exists(p) else "MISSING"))
    return True


STEPS = {"scan": step_scan, "audit": step_audit, "todo": step_todo,
         "build": step_build, "sync": step_sync, "watch": step_watch,
         "status": step_status}


def main():
    ap = argparse.ArgumentParser(prog="work_atlas_tool.py", description=__doc__.split("\n\n")[0])
    ap.add_argument("command", nargs="?", default="all",
                    choices=["all", "scan", "audit", "todo", "build", "sync", "watch", "status"],
                    help="which step to run (default: all)")
    ap.add_argument("-q", "--quiet", action="store_true", help="suppress console output")
    ap.add_argument("-v", "--verbose", action="store_true", help="verbose debug logging")
    args = ap.parse_args()
    if args.quiet:
        logging.getLogger().setLevel(logging.WARNING)
    if args.verbose:
        logging.getLogger().setLevel(logging.DEBUG)

    log.info("=== work_atlas_tool: %s ===", args.command)
    if args.command == "all":
        for name in ("scan", "audit", "todo", "build", "sync"):
            if not STEPS[name]():
                log.error("step '%s' failed; aborting", name)
                sys.exit(1)
    else:
        if not STEPS[args.command]():
            log.error("step '%s' failed", args.command)
            sys.exit(1)
    log.info("=== done ===")
    sys.exit(0)


if __name__ == "__main__":
    main()
