"""Build GitHub database set from local OneDrive GitHub folder + export archive.

Tables: repos, languages, commits, export_events, meta
DB: infinity_memory/github_repos.db
Registry: infinity_core/github_link_registry.json
Ledger: infinity_memory/github_bridge_ledger.jsonl
English, UTC-5 / UTC-4 / UTC+7.
"""

from __future__ import annotations

import gzip
import json
import os
import re
import sqlite3
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

os.environ.setdefault("PYTHONUTF8", "1")
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

PROJECT_ROOT = Path(r"F:\Users\User\airflow_migration_project")
GITHUB_DIR = Path(r"F:\Users\User\OneDrive\เอกสาร(1)\GitHub")
DB_PATH = PROJECT_ROOT / "infinity_memory" / "github_repos.db"
REGISTRY_PATH = PROJECT_ROOT / "infinity_core" / "github_link_registry.json"
LEDGER_PATH = PROJECT_ROOT / "infinity_memory" / "github_bridge_ledger.jsonl"
EXPORT_GZ = GITHUB_DIR / "export-T-R0052-1788824307.json.gz"

LANG_BY_EXT = {
    ".py": "python", ".pyc": "python-bytecode", ".pyo": "python-bytecode",
    ".js": "javascript", ".mjs": "javascript", ".cjs": "javascript",
    ".ts": "typescript", ".tsx": "typescript", ".jsx": "javascript",
    ".json": "json", ".md": "markdown", ".html": "html", ".css": "css",
    ".yml": "yaml", ".yaml": "yaml", ".toml": "toml", ".ini": "ini",
    ".ps1": "powershell", ".sh": "shell", ".bash": "shell",
    ".go": "go", ".rs": "rust", ".java": "java", ".c": "c", ".h": "c-header",
    ".cpp": "cpp", ".hpp": "cpp-header", ".cs": "csharp", ".rb": "ruby",
    ".php": "php", ".sql": "sql", ".xml": "xml", ".svg": "svg",
    ".png": "image", ".jpg": "image", ".jpeg": "image", ".gif": "image",
    ".ico": "image", ".webp": "image", ".pdf": "pdf", ".zip": "archive",
    ".gz": "archive", ".tar": "archive", ".exe": "binary", ".dll": "binary",
    ".so": "binary", ".dylib": "binary", ".wasm": "wasm", ".lock": "lock",
}

SKIP_DIR = {".git", "node_modules", ".venv", "__pycache__", "dist", "build", ".cache"}


def dual_tz(dt: datetime | None) -> dict:
    if dt is None:
        return {"utc_minus_5": None, "utc_minus_4": None, "utc_plus_7": None}
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    from datetime import timedelta
    return {
        "utc_minus_5": dt.astimezone(timezone(timedelta(hours=-5))).isoformat(),
        "utc_minus_4": dt.astimezone(timezone(timedelta(hours=-4))).isoformat(),
        "utc_plus_7": dt.astimezone(timezone(timedelta(hours=7))).isoformat(),
    }


def dual_stamp_now() -> dict:
    now = datetime.now(timezone.utc)
    return {
        "generated_at_utc": now.isoformat(),
        "generated_utc_minus_5": now.isoformat(),
        "generated_utc_plus_7": now.isoformat(),
    }


def ledger(action: str, status: str, details: dict | str):
    rec = {
        "ts": datetime.now(timezone.utc).isoformat(),
        "bridge": "github-repos-db",
        "action": action,
        "status": status,
        "details": details,
    }
    LEDGER_PATH.parent.mkdir(parents=True, exist_ok=True)
    with LEDGER_PATH.open("a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")


def _short_path(p: Path) -> str:
    s = str(p)
    try:
        import ctypes
        buf = ctypes.create_unicode_buffer(1024)
        n = ctypes.windll.kernel32.GetShortPathNameW(s, buf, 1024)
        if n and buf.value:
            return buf.value
    except Exception:
        pass
    return s


_GIT_CREATIONFLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def run_git(repo: Path, *args: str, timeout: int = 45) -> str:
    env = os.environ.copy()
    env["PYTHONUTF8"] = "1"
    env["LC_ALL"] = "C.UTF-8"
    short = _short_path(repo)
    long_p = str(repo)
    candidates = [
        (["git", "-C", short, *args], short),
        (["git", "-C", long_p, *args], None),
        (["git", "-C", long_p, *args], None),
    ]
    for cmd, cwd in candidates:
        try:
            out = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout,
                creationflags=_GIT_CREATIONFLAGS,
                env=env,
                cwd=cwd,
            )
            if out.returncode == 0:
                return (out.stdout or "").strip()
        except Exception:
            continue
    try:
        out = subprocess.run(
            ["git", *args],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
            creationflags=_GIT_CREATIONFLAGS,
            env=env,
            cwd=short if os.path.isdir(short) else long_p,
        )
        if out.returncode == 0:
            return (out.stdout or "").strip()
    except Exception:
        pass
    return ""


def scan_repo(repo: Path) -> dict | None:
    if not (repo / ".git").exists():
        return None
    name = repo.name
    remote = run_git(repo, "remote", "get-url", "origin")
    branch = run_git(repo, "rev-parse", "--abbrev-ref", "HEAD")
    commits_s = run_git(repo, "rev-list", "--count", "HEAD")
    commits = int(commits_s) if commits_s.isdigit() else 0
    last_raw = run_git(repo, "log", "-1", "--format=%H|%cI|%an|%ae|%s")
    last_hash = last_author = last_email = last_subject = None
    last_at = None
    if last_raw:
        parts = last_raw.split("|", 4)
        if len(parts) == 5:
            last_hash, iso, last_author, last_email, last_subject = parts
            try:
                last_at = datetime.fromisoformat(iso)
            except ValueError:
                last_at = None

    langs: dict[str, int] = {}
    exts: dict[str, int] = {}
    file_count = 0
    total_bytes = 0
    for root, dirs, files in os.walk(repo):
        dirs[:] = [d for d in dirs if d not in SKIP_DIR]
        for fn in files:
            if fn == ".git":
                continue
            file_count += 1
            ext = Path(fn).suffix.lower()
            exts[ext] = exts.get(ext, 0) + 1
            lang = LANG_BY_EXT.get(ext) or (ext.lstrip(".") or "unknown")
            langs[lang] = langs.get(lang, 0) + 1
            try:
                total_bytes += os.path.getsize(Path(root) / fn)
            except OSError:
                pass

    owner = ""
    m = re.search(r"github\.com[:/]([^/]+)/", remote or "")
    if m:
        owner = m.group(1)
    repo_name_on_gh = ""
    m2 = re.search(r"github\.com[:/][^/]+/([^/]+?)(?:\.git)?$", remote or "")
    if m2:
        repo_name_on_gh = m2.group(1)

    category = "general"
    low = name.lower()
    if "cli" in low:
        category = "tooling"
    elif any(x in low for x in ("javascript", "js", "vscode", "aws")):
        category = "frontend"
    elif any(x in low for x in ("python", "py", "airflow", "dags")):
        category = "backend"
    elif any(x in low for x in ("hub", "this-project", "master")):
        category = "workspace"

    return {
        "name": name,
        "path": str(repo),
        "remote_url": remote or None,
        "owner": owner or None,
        "github_repo": repo_name_on_gh or None,
        "branch": branch or None,
        "commit_count": commits,
        "last_commit_hash": last_hash,
        "last_commit_at": last_at.isoformat() if last_at else None,
        "last_commit_author": last_author,
        "last_commit_email": last_email,
        "last_commit_subject": last_subject,
        "file_count": file_count,
        "total_bytes": total_bytes,
        "category": category,
        "language_top": max(langs.items(), key=lambda kv: kv[1])[0] if langs else None,
        "languages_json": json.dumps(langs, ensure_ascii=False),
        "extensions_json": json.dumps(exts, ensure_ascii=False),
        "mtime_utc": datetime.fromtimestamp(repo.stat().st_mtime, tz=timezone.utc).isoformat(),
    }


def init_db(conn: sqlite3.Connection):
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS repos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            path TEXT NOT NULL,
            remote_url TEXT,
            owner TEXT,
            github_repo TEXT,
            branch TEXT,
            commit_count INTEGER DEFAULT 0,
            last_commit_hash TEXT,
            last_commit_at TEXT,
            last_commit_author TEXT,
            last_commit_email TEXT,
            last_commit_subject TEXT,
            file_count INTEGER DEFAULT 0,
            total_bytes INTEGER DEFAULT 0,
            category TEXT,
            language_top TEXT,
            languages_json TEXT,
            extensions_json TEXT,
            mtime_utc TEXT,
            scanned_at TEXT
        );
        CREATE TABLE IF NOT EXISTS languages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            repo_id INTEGER NOT NULL,
            language TEXT NOT NULL,
            file_count INTEGER NOT NULL,
            FOREIGN KEY(repo_id) REFERENCES repos(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS commits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            repo_id INTEGER NOT NULL,
            hash TEXT NOT NULL,
            author TEXT,
            email TEXT,
            subject TEXT,
            committed_at TEXT,
            FOREIGN KEY(repo_id) REFERENCES repos(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS export_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            action TEXT,
            actor TEXT,
            org TEXT,
            operation_type TEXT,
            created_at TEXT,
            created_iso TEXT,
            raw_json TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_lang_repo ON languages(repo_id);
        CREATE INDEX IF NOT EXISTS idx_commits_repo ON commits(repo_id);
        CREATE INDEX IF NOT EXISTS idx_events_action ON export_events(action);
        CREATE INDEX IF NOT EXISTS idx_events_created ON export_events(created_at);
        """
    )


def ingest_recent_commits(conn: sqlite3.Connection, repo_id: int, repo: Path, limit: int = 30):
    raw = run_git(repo, "log", f"-{limit}", "--format=%H|%cI|%an|%ae|%s", timeout=60)
    if not raw:
        return 0
    n = 0
    for line in raw.splitlines():
        parts = line.split("|", 4)
        if len(parts) != 5:
            continue
        h, iso, an, ae, sub = parts
        conn.execute(
            "INSERT INTO commits (repo_id, hash, author, email, subject, committed_at) VALUES (?,?,?,?,?,?)",
            (repo_id, h, an, ae, sub, iso),
        )
        n += 1
    return n


def ingest_export(conn: sqlite3.Connection, limit_lines: int = 50000) -> int:
    if not EXPORT_GZ.exists():
        return 0
    count = 0
    with gzip.open(EXPORT_GZ, "rt", encoding="utf-8", errors="replace") as f:
        for i, line in enumerate(f):
            if i >= limit_lines:
                break
            line = line.strip()
            if not line or not line.startswith("{"):
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue
            if not isinstance(obj, dict):
                continue
            created = obj.get("created_at")
            iso = None
            if isinstance(created, (int, float)):
                try:
                    iso = datetime.fromtimestamp(created / 1000.0, tz=timezone.utc).isoformat()
                except (OverflowError, OSError, ValueError):
                    iso = None
            conn.execute(
                "INSERT INTO export_events (action, actor, org, operation_type, created_at, created_iso, raw_json) VALUES (?,?,?,?,?,?,?)",
                (
                    obj.get("action"),
                    obj.get("actor") or obj.get("user"),
                    obj.get("org"),
                    obj.get("operation_type"),
                    str(created) if created is not None else None,
                    iso,
                    line if len(line) < 20000 else line[:20000],
                ),
            )
            count += 1
    return count


def write_registry(repos: list[dict]):
    links = {}
    for r in repos:
        links[r["name"]] = {
            "path": r["path"],
            "category": r["category"],
            "remote_url": r["remote_url"],
            "branch": r["branch"],
            "commit_count": r["commit_count"],
            "language_top": r["language_top"],
            "linked_at": datetime.now(timezone.utc).isoformat(),
        }
    REGISTRY_PATH.parent.mkdir(parents=True, exist_ok=True)
    with REGISTRY_PATH.open("w", encoding="utf-8") as f:
        json.dump(links, f, indent=4, ensure_ascii=False)
    return links


def main() -> int:
    ledger("BUILD_START", "INFO", {"github_dir": str(GITHUB_DIR)})
    if not GITHUB_DIR.exists():
        ledger("BUILD_ERROR", "CRITICAL", {"error": "github dir missing"})
        print("GitHub dir not found", file=sys.stderr)
        return 1

    repos: list[dict] = []
    for item in sorted(GITHUB_DIR.iterdir(), key=lambda p: p.name.lower()):
        if not item.is_dir():
            continue
        if item.name in SKIP_DIR:
            continue
        rec = scan_repo(item)
        if rec:
            repos.append(rec)

    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    try:
        init_db(conn)
        conn.execute("DELETE FROM export_events")
        conn.execute("DELETE FROM languages")
        conn.execute("DELETE FROM commits")
        conn.execute("DELETE FROM repos")

        now = datetime.now(timezone.utc).isoformat()
        commit_rows = 0
        for r in repos:
            cur = conn.execute(
                """INSERT INTO repos
                (name, path, remote_url, owner, github_repo, branch, commit_count,
                 last_commit_hash, last_commit_at, last_commit_author, last_commit_email,
                 last_commit_subject, file_count, total_bytes, category, language_top,
                 languages_json, extensions_json, mtime_utc, scanned_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    r["name"], r["path"], r["remote_url"], r["owner"], r["github_repo"],
                    r["branch"], r["commit_count"], r["last_commit_hash"], r["last_commit_at"],
                    r["last_commit_author"], r["last_commit_email"], r["last_commit_subject"],
                    r["file_count"], r["total_bytes"], r["category"], r["language_top"],
                    r["languages_json"], r["extensions_json"], r["mtime_utc"], now,
                ),
            )
            repo_id = cur.lastrowid
            langs = json.loads(r["languages_json"] or "{}")
            for lang, cnt in langs.items():
                conn.execute(
                    "INSERT INTO languages (repo_id, language, file_count) VALUES (?,?,?)",
                    (repo_id, lang, cnt),
                )
            commit_rows += ingest_recent_commits(conn, repo_id, Path(r["path"]))

        export_rows = ingest_export(conn)
        registry = write_registry(repos)

        totals = {
            "repo_count": len(repos),
            "commit_rows": commit_rows,
            "export_rows": export_rows,
            "registry_count": len(registry),
            "db_bytes": DB_PATH.stat().st_size,
        }
        meta = {
            "tool": "github_db_build.py",
            "tool_version": "1.0",
            "source": str(GITHUB_DIR),
            "export_gz": str(EXPORT_GZ) if EXPORT_GZ.exists() else None,
            **dual_stamp_now(),
            **totals,
        }
        for k, v in meta.items():
            conn.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES (?,?)",
                (k, json.dumps(v, ensure_ascii=False) if not isinstance(v, str) else v),
            )
        conn.commit()
        print(json.dumps(meta, ensure_ascii=False, indent=2))
        ledger("BUILD_OK", "SUCCESS", totals)
        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
