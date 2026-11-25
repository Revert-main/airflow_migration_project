"""Context Packer - turn a project into an AI-friendly single file (localfree).

Inspired by repomix / gitingest / code2prompt, but fully offline and integrated
with the Work Atlas (reuses file_inventory.json and key_manifest.json).

Usage:
    python context_packer.py                 # pack to Markdown (default)
    python context_packer.py --format xml    # XML
    python context_packer.py --format json   # JSON
    python context_packer.py --format plain  # plain text
    python context_packer.py --budget 200000 # fail (exit 2) if over N tokens
    python context_packer.py --include "dags/**/*.py" --ignore "*.bak*"
    python context_packer.py --compress      # strip comments + blank lines
    python context_packer.py --redact        # drop files listed in key_manifest
    python context_packer.py --watch         # auto-repack on change

Output: deploy_out/context_pack/context.<ext>
"""
from __future__ import annotations

import argparse, fnmatch, json, os, re, sys, time, datetime as dt
import hashlib

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "deploy_out", "context_pack")
os.makedirs(OUT, exist_ok=True)

SKIP_DIRS = {".venv", "node_modules", ".git", ".cache", "__pycache__", ".npm",
             ".opencode", ".agents", "bin", "pgdata", "logs", ".vscode",
             "bot_vscode_sim", ".workfiles-imgcache", "deploy_out", "infinity_memory",
             ".playwright-mcp", "nexus_core.build", "WhoisWho", "generated_modes",
             "thisgood", "element", ".foundry"}

# .gitignore awareness
_GITIGNORE = []
try:
    for line in open(os.path.join(ROOT, ".gitignore"), encoding="utf-8", errors="replace"):
        line = line.strip()
        if line and not line.startswith("#"):
            _GITIGNORE.append(line)
except Exception:
    pass
def _ignored(rel):
    for pat in _GITIGNORE:
        if fnmatch.fnmatch(rel, pat) or fnmatch.fnmatch(os.path.basename(rel), pat):
            return True
        if pat.endswith("/") and rel.startswith(pat.rstrip("/") + "/"):
            return True
    return False

# secret files from key audit
_SECRET_PATHS = set()
try:
    km = json.load(open(os.path.join(ROOT, "deploy_out", "work_atlas", "key_manifest.json"), encoding="utf-8"))
    for c in km.get("candidates", []):
        _SECRET_PATHS.add(c["path"])
except Exception:
    pass

EXTS_TEXT = (".py", ".ps1", ".js", ".cjs", ".mjs", ".ts", ".tsx", ".md", ".html",
             ".css", ".sh", ".bat", ".yml", ".yaml", ".toml", ".json", ".txt",
             ".sql", ".cfg", ".ini", ".env")


def walk_files(include=None, ignore=None):
    out = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS and ":" not in d]
        for fn in filenames:
            if not fn.endswith(EXTS_TEXT):
                continue
            p = os.path.join(dirpath, fn)
            rel = os.path.relpath(p, ROOT).replace("\\", "/")
            if _ignored(rel):
                continue
            if include and not any(fnmatch.fnmatch(rel, g) for g in include):
                continue
            if ignore and any(fnmatch.fnmatch(rel, g) for g in ignore):
                continue
            out.append((rel, p))
    out.sort()
    return out


def est_tokens(text):
    return max(1, len(text) // 4)


def read_text(p):
    try:
        with open(p, "r", encoding="utf-8", errors="replace") as fh:
            return fh.read()
    except Exception:
        return None


def compress(text):
    lines = []
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if s.startswith("#") or s.startswith("//") or s.startswith("/*") or s.startswith("*"):
            continue
        lines.append(line.rstrip())
    return "\n".join(lines)


def pack(files, fmt, do_compress, redact):
    entries = []
    total_tokens = 0
    skipped_secrets = 0
    for rel, p in files:
        if redact and rel in _SECRET_PATHS:
            skipped_secrets += 1
            continue
        text = read_text(p)
        if text is None:
            continue
        if do_compress:
            text = compress(text)
        toks = est_tokens(text)
        total_tokens += toks
        entries.append({"path": rel, "content": text, "tokens": toks, "size": os.path.getsize(p)})

    if fmt == "json":
        obj = {
            "generated_at": dt.datetime.now().isoformat(timespec="seconds"),
            "root": ROOT,
            "file_count": len(entries),
            "total_tokens_est": total_tokens,
            "skipped_secrets": skipped_secrets,
            "files": {e["path"]: e["content"] for e in entries},
        }
        return json.dumps(obj, indent=2, ensure_ascii=False), total_tokens, len(entries), skipped_secrets

    if fmt == "xml":
        parts = ['<?xml version="1.0" encoding="UTF-8"?>',
                 "<context_pack>",
                 "  <meta>",
                 "    <generated>%s</generated>" % dt.datetime.now().isoformat(timespec="seconds"),
                 "    <file_count>%d</file_count>" % len(entries),
                 "    <total_tokens_est>%d</total_tokens_est>" % total_tokens,
                 "  </meta>",
                 "  <files>"]
        for e in entries:
            parts.append('    <file path="%s" tokens="%d">' % (e["path"].replace("&", "&amp;").replace("<", "&lt;"), e["tokens"]))
            parts.append(e["content"])
            parts.append("    </file>")
        parts.append("  </files>")
        parts.append("</context_pack>")
        return "\n".join(parts), total_tokens, len(entries), skipped_secrets

    if fmt == "plain":
        parts = []
        parts.append("CONTEXT PACK - %s" % ROOT)
        parts.append("files=%d tokens(est)=%d" % (len(entries), total_tokens))
        parts.append("=" * 70)
        for e in entries:
            parts.append("")
            parts.append("=" * 70)
            parts.append("FILE: %s  (tokens~%d)" % (e["path"], e["tokens"]))
            parts.append("=" * 70)
            parts.append(e["content"])
        return "\n".join(parts), total_tokens, len(entries), skipped_secrets

    # markdown (default)
    parts = []
    parts.append("# Context Pack")
    parts.append("")
    parts.append("- Root: `%s`" % ROOT)
    parts.append("- Generated: %s" % dt.datetime.now().isoformat(timespec="seconds"))
    parts.append("- Files: %d" % len(entries))
    parts.append("- Tokens (est.): %d" % total_tokens)
    if skipped_secrets:
        parts.append("- Skipped (secret): %d" % skipped_secrets)
    parts.append("")
    parts.append("## Directory structure")
    parts.append("```")
    for e in entries:
        parts.append(e["path"])
    parts.append("```")
    parts.append("")
    parts.append("## Files")
    parts.append("")
    for e in entries:
        lang = os.path.splitext(e["path"])[1].lstrip(".") or "text"
        parts.append("### %s" % e["path"])
        parts.append("")
        parts.append("```%s" % lang)
        parts.append(e["content"])
        parts.append("```")
        parts.append("")
    return "\n".join(parts), total_tokens, len(entries), skipped_secrets


EXT_MAP = {"md": "md", "markdown": "md", "xml": "xml", "json": "json", "plain": "txt", "txt": "txt"}


def main():
    ap = argparse.ArgumentParser(prog="context_packer.py", description=__doc__.split("\n\n")[0])
    ap.add_argument("--format", "-f", default="md", choices=["md", "markdown", "xml", "json", "plain", "txt"],
                    help="output format (default: md)")
    ap.add_argument("--budget", type=int, default=0, help="token budget; exit 2 if exceeded")
    ap.add_argument("--include", default="", help="comma-separated glob patterns to include")
    ap.add_argument("--ignore", default="", help="comma-separated glob patterns to ignore")
    ap.add_argument("--compress", action="store_true", help="strip comments and blank lines")
    ap.add_argument("--redact", action="store_true", help="drop files listed in key_manifest.json")
    ap.add_argument("--watch", action="store_true", help="auto-repack on change")
    ap.add_argument("-q", "--quiet", action="store_true")
    args = ap.parse_args()

    include = [g.strip() for g in args.include.split(",") if g.strip()]
    ignore = [g.strip() for g in args.ignore.split(",") if g.strip()]

    def run_once():
        files = walk_files(include, ignore)
        fmt = args.format
        out_ext = EXT_MAP.get(fmt, "md")
        content, toks, n, skipped = pack(files, fmt, args.compress, args.redact)
        out_path = os.path.join(OUT, "context." + out_ext)
        with open(out_path, "w", encoding="utf-8") as fh:
            fh.write(content)
        if not args.quiet:
            print("packed %d files, ~%d tokens -> %s (skipped secrets: %d)"
                  % (n, toks, out_path, skipped))
        # token budget guard
        if args.budget and toks > args.budget:
            print("BUDGET EXCEEDED: %d > %d" % (toks, args.budget), file=sys.stderr)
            return 2
        return 0

    if args.watch:
        last = 0
        def snap():
            latest = 0
            for dp, dns, fns in os.walk(ROOT):
                dns[:] = [d for d in dns if d not in SKIP_DIRS and ":" not in d]
                for fn in fns:
                    try:
                        latest = max(latest, os.path.getmtime(os.path.join(dp, fn)))
                    except OSError:
                        pass
            return latest
        last = snap()
        try:
            while True:
                time.sleep(5)
                cur = snap()
                if cur > last:
                    last = cur
                    rc = run_once()
                    if rc != 0:
                        return rc
        except KeyboardInterrupt:
            return 0
    else:
        sys.exit(run_once())


if __name__ == "__main__":
    main()
