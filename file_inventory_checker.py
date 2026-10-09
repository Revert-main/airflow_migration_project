#!/usr/bin/env python3
"""File inventory checker — lists all work files with multi-timezone timestamps (UTC-5 / UTC-4 / UTC+7), English mode."""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from dataclasses import dataclass, asdict
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Iterator, Optional

PROJECT_ROOT = Path(__file__).resolve().parent

TZ_UTC_MINUS_5 = timezone(timedelta(hours=-5), name="UTC-5")
TZ_UTC_MINUS_4 = timezone(timedelta(hours=-4), name="UTC-4")
TZ_UTC_PLUS_7 = timezone(timedelta(hours=7), name="UTC+7")

DEFAULT_EXCLUDE_DIRS = {
    ".venv",
    "node_modules",
    "__pycache__",
    ".git",
    "tr4200812",
    "this_project.egg-info",
    "uploads/eurlex_extract",
    "blobs",
    ".codeoss",
    ".cache",
    ".npm",
    ".gemini",
}

DEFAULT_EXCLUDE_SUFFIXES = {
    ".pyc",
    ".pyo",
    ".partial",
    ".partial-0",
    ".partial-1",
    ".partial-2",
    ".partial-3",
    ".partial-4",
    ".partial-5",
    ".partial-6",
    ".partial-7",
    ".partial-8",
    ".partial-9",
    ".partial-10",
    ".partial-11",
}


@dataclass(frozen=True)
class FileRecord:
    relative_path: str
    absolute_path: str
    size_bytes: int
    modified_utc: str
    modified_utc_minus_5: str
    modified_utc_minus_4: str
    modified_utc_plus_7: str
    extension: str
    is_text: bool


def _fmt(dt: datetime, tz: timezone) -> str:
    return dt.astimezone(tz).strftime("%Y-%m-%d %H:%M:%S")


def _is_excluded(rel_path: Path, exclude_dirs: set[str], exclude_suffixes: set[str]) -> bool:
    parts = rel_path.parts
    for i in range(len(parts)):
        sub = Path(*parts[: i + 1]).as_posix()
        if sub in exclude_dirs or parts[i] in exclude_dirs:
            return True
    if rel_path.suffix.lower() in exclude_suffixes:
        return True
    name = rel_path.name
    for suf in exclude_suffixes:
        if name.endswith(suf):
            return True
    return False


def _looks_like_text(path: Path) -> bool:
    text_ext = {
        ".py", ".js", ".ts", ".tsx", ".jsx", ".cjs", ".mjs", ".json", ".jsonl",
        ".md", ".txt", ".csv", ".html", ".htm", ".css", ".scss", ".yml", ".yaml",
        ".toml", ".ini", ".cfg", ".conf", ".bat", ".ps1", ".sh", ".go", ".rs",
        ".java", ".c", ".h", ".cpp", ".hpp", ".sql", ".xml", ".svg", ".env",
        ".log", ".dot", ".lock", ".gitignore", ".properties",
    }
    if path.suffix.lower() in text_ext:
        return True
    if path.name in {"requirements.txt", "README.md", "LICENSE", "Makefile", "Dockerfile"}:
        return True
    return False


def iter_work_files(
    root: Path,
    exclude_dirs: Optional[set[str]] = None,
    exclude_suffixes: Optional[set[str]] = None,
) -> Iterator[FileRecord]:
    exclude_dirs = exclude_dirs if exclude_dirs is not None else set(DEFAULT_EXCLUDE_DIRS)
    exclude_suffixes = exclude_suffixes if exclude_suffixes is not None else set(DEFAULT_EXCLUDE_SUFFIXES)

    for dirpath, dirnames, filenames in os.walk(root):
        current = Path(dirpath)
        rel_dir = current.relative_to(root)
        # prune excluded directories in-place
        dirnames[:] = [
            d for d in dirnames
            if not _is_excluded(rel_dir / d, exclude_dirs, exclude_suffixes)
        ]
        for filename in filenames:
            abs_path = current / filename
            rel_path = abs_path.relative_to(root)
            if _is_excluded(rel_path, exclude_dirs, exclude_suffixes):
                continue
            try:
                st = abs_path.stat()
            except OSError:
                continue
            mtime = datetime.fromtimestamp(st.st_mtime, tz=timezone.utc)
            yield FileRecord(
                relative_path=rel_path.as_posix(),
                absolute_path=str(abs_path),
                size_bytes=st.st_size,
                modified_utc=mtime.strftime("%Y-%m-%d %H:%M:%S"),
                modified_utc_minus_5=_fmt(mtime, TZ_UTC_MINUS_5),
                modified_utc_minus_4=_fmt(mtime, TZ_UTC_MINUS_4),
                modified_utc_plus_7=_fmt(mtime, TZ_UTC_PLUS_7),
                extension=abs_path.suffix.lower(),
                is_text=_looks_like_text(abs_path),
            )


def _scan_timestamps() -> dict[str, str]:
    now = datetime.now(timezone.utc)
    return {
        "scan_time_utc": now.strftime("%Y-%m-%d %H:%M:%S"),
        "scan_time_utc_minus_5": _fmt(now, TZ_UTC_MINUS_5),
        "scan_time_utc_minus_4": _fmt(now, TZ_UTC_MINUS_4),
        "scan_time_utc_plus_7": _fmt(now, TZ_UTC_PLUS_7),
        "scan_epoch": str(now.timestamp()),
    }


def build_inventory(
    root: Path,
    exclude_dirs: Optional[set[str]] = None,
    exclude_suffixes: Optional[set[str]] = None,
) -> dict:
    records = list(iter_work_files(root, exclude_dirs, exclude_suffixes))
    records.sort(key=lambda r: r.relative_path.lower())
    meta = _scan_timestamps()
    meta["project_root"] = str(root)
    meta["file_count"] = len(records)
    meta["total_size_bytes"] = sum(r.size_bytes for r in records)
    meta["language_mode"] = "en"
    meta["supported_timezones"] = ["UTC-5", "UTC-4", "UTC+7"]
    return {
        "meta": meta,
        "files": [asdict(r) for r in records],
    }


def write_csv(inventory: dict, out_path: Path) -> None:
    fields = [
        "relative_path",
        "size_bytes",
        "modified_utc",
        "modified_utc_minus_5",
        "modified_utc_minus_4",
        "modified_utc_plus_7",
        "extension",
        "is_text",
    ]
    with out_path.open("w", newline="", encoding="utf-8") as f:
        f.write(f"# scan_time_utc={inventory['meta']['scan_time_utc']}\n")
        f.write(f"# scan_time_utc_minus_5={inventory['meta']['scan_time_utc_minus_5']}\n")
        f.write(f"# scan_time_utc_minus_4={inventory['meta']['scan_time_utc_minus_4']}\n")
        f.write(f"# scan_time_utc_plus_7={inventory['meta']['scan_time_utc_plus_7']}\n")
        f.write(f"# file_count={inventory['meta']['file_count']}\n")
        writer = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(inventory["files"])


def write_markdown(inventory: dict, out_path: Path) -> None:
    meta = inventory["meta"]
    lines = [
        "# File Inventory — Airflow Migration Project",
        "",
        f"- **Scan time (UTC):**     {meta['scan_time_utc']}",
        f"- **Scan time (UTC-5):**   {meta['scan_time_utc_minus_5']}",
        f"- **Scan time (UTC-4):**   {meta['scan_time_utc_minus_4']}",
        f"- **Scan time (UTC+7):**   {meta['scan_time_utc_plus_7']}",
        f"- **Epoch:**               {meta['scan_epoch']}",
        f"- **Project root:**        `{meta['project_root']}`",
        f"- **File count:**          {meta['file_count']}",
        f"- **Total size (bytes):**  {meta['total_size_bytes']}",
        f"- **Language mode:**       English (`en`)",
        f"- **Timezones:**           UTC-5, UTC-4, UTC+7",
        "",
        "## Files",
        "",
        "| # | Relative Path | Size (bytes) | Modified (UTC) | Modified (UTC-5) | Modified (UTC-4) | Modified (UTC+7) | Ext | Text |",
        "|---|---------------|--------------|----------------|------------------|------------------|-----|------|",
    ]
    for i, rec in enumerate(inventory["files"], start=1):
        lines.append(
            f"| {i} | `{rec['relative_path']}` | {rec['size_bytes']} | "
            f"{rec['modified_utc']} | {rec['modified_utc_minus_5']} | "
            f"{rec['modified_utc_minus_4']} | {rec['modified_utc_plus_7']} | "
            f"{rec['extension'] or '-'} | "
            f"{'yes' if rec['is_text'] else 'no'} |"
        )
    lines.append("")
    out_path.write_text("\n".join(lines), encoding="utf-8")


def write_json(inventory: dict, out_path: Path) -> None:
    out_path.write_text(json.dumps(inventory, ensure_ascii=False, indent=2), encoding="utf-8")


def print_summary(inventory: dict, limit: int = 0) -> None:
    meta = inventory["meta"]
    print("=" * 72)
    print("FILE INVENTORY CHECKER — English mode")
    print("=" * 72)
    print(f"Scan time (UTC):    {meta['scan_time_utc']}")
    print(f"Scan time (UTC-5):  {meta['scan_time_utc_minus_5']}")
    print(f"Scan time (UTC-4):  {meta['scan_time_utc_minus_4']}")
    print(f"Scan time (UTC+7):  {meta['scan_time_utc_plus_7']}")
    print(f"Epoch:              {meta['scan_epoch']}")
    print(f"Project root:       {meta['project_root']}")
    print(f"File count:         {meta['file_count']}")
    print(f"Total size (bytes): {meta['total_size_bytes']}")
    print("-" * 72)
    rows = inventory["files"] if limit <= 0 else inventory["files"][:limit]
    for rec in rows:
        print(
            f"  {rec['modified_utc_plus_7']} | {rec['modified_utc_minus_5']} | {rec['modified_utc_minus_4']} | "
            f"{rec['size_bytes']:>10} | {rec['relative_path']}"
        )
    if limit > 0 and len(inventory["files"]) > limit:
        print(f"  ... ({len(inventory['files']) - limit} more files)")
    print("=" * 72)


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Check all work files and stamp every entry with UTC-5, UTC-4, and UTC+7 timestamps (English mode)."
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=PROJECT_ROOT,
        help="Project root to scan (default: script directory)",
    )
    parser.add_argument(
        "--format",
        choices=["summary", "csv", "markdown", "json", "all"],
        default="summary",
        help="Output format (default: summary)",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=None,
        help="Output file path (for csv/markdown/json). Default: file_inventory.<ext> under root",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=0,
        help="Limit printed rows in summary mode (0 = all)",
    )
    parser.add_argument(
        "--include-excluded",
        action="store_true",
        help="Do not skip default exclude directories/suffixes",
    )
    args = parser.parse_args(argv)

    root = args.root.resolve()
    if not root.is_dir():
        print(f"ERROR: root directory not found: {root}", file=sys.stderr)
        return 1

    exclude_dirs: Optional[set[str]] = set() if args.include_excluded else None
    exclude_suffixes: Optional[set[str]] = set() if args.include_excluded else None

    inventory = build_inventory(root, exclude_dirs, exclude_suffixes)

    fmt = args.format
    if fmt in ("summary", "all"):
        print_summary(inventory, limit=args.limit)

    if fmt in ("csv", "all"):
        out = args.out if (args.out and args.out.suffix.lower() == ".csv") else root / "file_inventory.csv"
        write_csv(inventory, out)
        print(f"Wrote CSV: {out}")

    if fmt in ("markdown", "all"):
        out = args.out if (args.out and args.out.suffix.lower() in (".md", ".markdown")) else root / "file_inventory.md"
        write_markdown(inventory, out)
        print(f"Wrote Markdown: {out}")

    if fmt in ("json", "all"):
        out = args.out if (args.out and args.out.suffix.lower() == ".json") else root / "file_inventory.json"
        write_json(inventory, out)
        print(f"Wrote JSON: {out}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
