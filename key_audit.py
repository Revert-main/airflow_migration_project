"""Audit where the keys live, without ever printing or copying their values.

Metadata only: relative path, size, mtime, file sha256, kind, JSON field *names*
(and service-account client_email). Then map each key to the work files that
reference it. Writes key_manifest.json + key_audit.md.
"""
import datetime as dt
import hashlib
import io
import json
import os
import re
import sys

ROOT = r"C:\Users\User\airflow_migration_project"
OUT = os.path.join(ROOT, "deploy_out", "work_atlas")

SKIP_DIRS = {".venv", "node_modules", ".git", ".cache", "__pycache__", ".npm",
             ".opencode", ".agents", "bin", "pgdata", "logs", ".vscode",
             "bot_vscode_sim", ".workfiles-imgcache", "deploy_out",
             "infinity_memory", ".playwright-mcp", "nexus_core.build",
             "WhoisWho", "generated_modes", "thisgood", "element", ".foundry"}
try:
    import json as _j
    _cfg = _j.load(open(os.path.join(ROOT, ".work_atlas.json"), encoding="utf-8"))
    for _d in _cfg.get("exclude_dirs", []):
        SKIP_DIRS.add(_d)
except Exception:
    pass

# .gitignore awareness (best-effort)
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

NAME_HINT = re.compile(
    r"(service.?account|secret|token|credential|api.?key|apikey|"
    r"\.env|\.pem$|\.p12$|\.pfx$|private|oauth)", re.I)
CONTENT_HINT = re.compile(
    r"(\"private_key\"\s*:|-----BEGIN [A-Z ]*PRIVATE KEY-----|"
    r"\"type\"\s*:\s*\"service_account\"|client_secret|\"api_key\"\s*:|"
    r"\"password\"\s*:|Bearer [A-Za-z0-9._-]{12,}|x-goog-api-key)", re.I)
CANDIDATE_NAMES = {".secrets.local.json", ".mcp.json", "config.json",
                   ".deployment.json", "lmstudio.json", "_secrets.cjs",
                   "web_tokens.json", "exec_token.txt", "keys.cjs"}
TEXT_EXT = (".py", ".ps1", ".js", ".cjs", ".mjs", ".json", ".md", ".html",
            ".sh", ".bat", ".txt", ".yml", ".yaml", ".toml", ".cfg", ".ini")


def sha256_file(p):
    h = hashlib.sha256()
    with open(p, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def rel(p):
    return os.path.relpath(p, ROOT).replace("\\", "/")


def walk_project():
    for dirpath, dirnames, filenames in os.walk(ROOT):
        keep = []
        for d in dirnames:
            if d in SKIP_DIRS:
                continue
            if ":" in d:            # mangled literal Windows-path dirs
                continue
            keep.append(d)
        dirnames[:] = keep
        for fn in filenames:
            fp = os.path.join(dirpath, fn)
            if _ignored(os.path.relpath(fp, ROOT).replace("\\", "/")):
                continue
            yield fp


def sniff(p, name):
    try:
        if os.path.getsize(p) > 2_000_000:
            return None
        with io.open(p, "rb") as fh:
            raw = fh.read(8192)
    except Exception:
        return None
    try:
        text = raw.decode("utf-8")
    except Exception:
        return None
    low = text.lower()
    kind = None
    details = {}
    # Try JSON first so a service-account key is classified correctly even
    # though its private_key field contains a PEM block.
    try:
        j = json.loads(text)
        if isinstance(j, dict) and (j.get("type") == "service_account" or "private_key" in j):
            kind = "service-account-json"
            details["fields"] = sorted(j.keys())
            for k in ("client_email", "project_id", "private_key_id"):
                if j.get(k):
                    details[k] = j[k]
        elif isinstance(j, dict) and (name in CANDIDATE_NAMES or NAME_HINT.search(name)):
            kind = "config-json"
            details["fields"] = sorted(j.keys())[:25]
    except Exception:
        pass
    if kind is None and "-----begin" in low and "private key-----" in low:
        kind = "private-key-pem"
    if kind is None and (name in CANDIDATE_NAMES or NAME_HINT.search(name)):
        kind = "config-or-token"
    if kind is None and CONTENT_HINT.search(text):
        kind = "secret-bearing-text"
    if kind is None:
        return None
    return kind, details


print("walking...", flush=True)
all_files = list(walk_project())
print("files walked:", len(all_files), flush=True)

candidates = []
sources = []
for p in all_files:
    name = os.path.basename(p)
    s = sniff(p, name)
    if s:
        kind, details = s
        try:
            st = os.stat(p)
        except Exception:
            continue
        candidates.append({
            "path": rel(p), "kind": kind, "size": st.st_size,
            "mtime": dt.datetime.fromtimestamp(st.st_mtime).isoformat(timespec="seconds"),
            "sha256": sha256_file(p), "details": details,
        })
    if name.endswith(TEXT_EXT):
        try:
            if os.path.getsize(p) <= 1_000_000:
                sources.append((rel(p), io.open(p, encoding="utf-8", errors="replace").read()))
        except Exception:
            pass

# Explicitly include the GCS service-account key (infinity_memory is huge/skipped).
gcs_dir = os.path.join(ROOT, "infinity_memory", "gcs")
if os.path.isdir(gcs_dir):
    for fn in os.listdir(gcs_dir):
        p = os.path.join(gcs_dir, fn)
        if not os.path.isfile(p):
            continue
        s = sniff(p, fn)
        if not s:
            continue
        kind, details = s
        st = os.stat(p)
        candidates.append({"path": rel(p), "kind": kind, "size": st.st_size,
            "mtime": dt.datetime.fromtimestamp(st.st_mtime).isoformat(timespec="seconds"),
            "sha256": sha256_file(p), "details": details})

print("candidates:", len(candidates), "sources:", len(sources), flush=True)

cand_abs = {os.path.abspath(os.path.join(ROOT, c["path"])) for c in candidates}
for c in candidates:
    base = os.path.basename(c["path"])
    stem = base.rsplit(".", 1)[0]
    hits = []
    for spath, txt in sources:
        if os.path.abspath(os.path.join(ROOT, spath)) in cand_abs:
            continue
        if base in txt or (len(stem) > 5 and stem in txt):
            hits.append(spath)
    c["referenced_by_count"] = len(hits)
    c["referenced_by"] = sorted(set(hits))[:12]

manifest = {
    "generated_at": dt.datetime.now().isoformat(timespec="seconds"),
    "project_root": ROOT,
    "note": "metadata only: no key values are stored here",
    "candidate_count": len(candidates),
    "candidates": sorted(candidates, key=lambda c: c["path"]),
}
os.makedirs(OUT, exist_ok=True)
with io.open(os.path.join(OUT, "key_manifest.json"), "w", encoding="utf-8") as fh:
    json.dump(manifest, fh, indent=2, ensure_ascii=False)

lines = ["# Key audit (metadata only)", "",
         "Generated: %s" % manifest["generated_at"],
         "Candidates: %d" % len(candidates),
         "No key values are stored in this report.", "",
         "| # | path | kind | size | sha256 (12) | refs |",
         "|---|------|------|------|-------------|------|"]
for i, c in enumerate(manifest["candidates"], 1):
    lines.append("| %d | `%s` | %s | %d | `%s` | %d |"
                 % (i, c["path"], c["kind"], c["size"], c["sha256"][:12],
                    c["referenced_by_count"]))
lines += ["", "## Detail and references", ""]
for c in manifest["candidates"]:
    lines.append("### `%s` (%s)" % (c["path"], c["kind"]))
    for k, v in c["details"].items():
        lines.append("- %s: %s" % (k, v))
    if c["referenced_by"]:
        for r in c["referenced_by"]:
            lines.append("- ref: `%s`" % r)
    else:
        lines.append("- ref: (no source reference found)")
    lines.append("")
with io.open(os.path.join(OUT, "key_audit.md"), "w", encoding="utf-8") as fh:
    fh.write("\n".join(lines))

print("wrote manifest + audit", flush=True)
for c in sorted(candidates, key=lambda c: -c["referenced_by_count"]):
    try:
        print(" %-64s %-22s refs=%d" % (c["path"][:64], c["kind"], c["referenced_by_count"]))
    except Exception:
        print(" (path with non-ascii) refs=%d" % c["referenced_by_count"])
