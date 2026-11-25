"""Scan the project's source files for TODO/FIXME/HACK/XXX/BUG markers.

Writes deploy_out/work_atlas/todo_report.json with counts and a sample list.
Metadata only; no file contents beyond the marker lines.
"""
from __future__ import annotations
import json, os, re, datetime as dt

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "deploy_out", "work_atlas")
os.makedirs(OUT, exist_ok=True)

SKIP_DIRS = {".venv", "node_modules", ".git", ".cache", "__pycache__", ".npm",
             ".opencode", ".agents", "bin", "pgdata", "logs", ".vscode",
             "bot_vscode_sim", ".workfiles-imgcache", "deploy_out", "infinity_memory",
             ".playwright-mcp", "nexus_core.build", "WhoisWho", "generated_modes",
             "thisgood", "element", ".foundry"}
try:
    import json as _j
    _cfg = _j.load(open(os.path.join(ROOT, ".work_atlas.json"), encoding="utf-8"))
    for _d in _cfg.get("exclude_dirs", []):
        SKIP_DIRS.add(_d)
except Exception:
    pass

_GITIGNORE = []
try:
    with open(os.path.join(ROOT, ".gitignore"), encoding="utf-8", errors="replace") as _f:
        for _line in _f:
            _line = _line.strip()
            if _line and not _line.startswith("#"):
                _GITIGNORE.append(_line)
except Exception:
    pass
import fnmatch as _fn
def _ignored(relpath):
    for pat in _GITIGNORE:
        if _fn.fnmatch(relpath, pat) or _fn.fnmatch(os.path.basename(relpath), pat):
            return True
        if pat.endswith("/") and relpath.startswith(pat.rstrip("/") + "/"):
            return True
    return False

MARKERS = ["TODO", "FIXME", "HACK", "XXX", "BUG", "NOTE"]
PAT = re.compile(r"\b(" + "|".join(MARKERS) + r")\b", re.I)
EXTS = (".py", ".ps1", ".js", ".cjs", ".mjs", ".ts", ".tsx", ".md", ".html",
        ".css", ".sh", ".bat", ".yml", ".yaml", ".toml")

counts = {m: 0 for m in MARKERS}
samples = []
total_files = 0
for dirpath, dirnames, filenames in os.walk(ROOT):
    dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS and ":" not in d]
    for fn in filenames:
        if not fn.endswith(EXTS):
            continue
        p = os.path.join(dirpath, fn)
        if _ignored(os.path.relpath(p, ROOT).replace("\\", "/")):
            continue
        try:
            if os.path.getsize(p) > 2_000_000:
                continue
            with open(p, "r", encoding="utf-8", errors="replace") as fh:
                for i, line in enumerate(fh, 1):
                    m = PAT.search(line)
                    if m:
                        tag = m.group(1).upper()
                        counts[tag] = counts.get(tag, 0) + 1
                        if len(samples) < 60:
                            samples.append({"file": os.path.relpath(p, ROOT).replace("\\", "/"),
                                           "line": i, "tag": tag,
                                           "text": line.strip()[:160]})
            total_files += 1
        except Exception:
            pass

report = {
    "generated_at": dt.datetime.now().isoformat(timespec="seconds"),
    "files_scanned": total_files,
    "counts": counts,
    "total_markers": sum(counts.values()),
    "samples": samples,
    "ok": True,
}
with open(os.path.join(OUT, "todo_report.json"), "w", encoding="utf-8") as fh:
    json.dump(report, fh, indent=2, ensure_ascii=False)
print("scanned %d files, markers=%d" % (total_files, sum(counts.values())))
for m in MARKERS:
    print("  %-6s %d" % (m, counts[m]))
