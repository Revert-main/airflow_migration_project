#!/usr/bin/env python3
"""PYC Loader/Reader — inspect Python .pyc files (header, disassembly, consts, names). English mode, UTC-5 / UTC-4 / UTC+7."""

from __future__ import annotations

import argparse
import dis
import marshal
import struct
import sys
import types
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

TZ_UTC_MINUS_5 = timezone(timedelta(hours=-5), name="UTC-5")
TZ_UTC_MINUS_4 = timezone(timedelta(hours=-4), name="UTC-4")
TZ_UTC_PLUS_7 = timezone(timedelta(hours=7), name="UTC+7")

PYCACHE = "__pycache__"


def dual_ts(dt: datetime) -> str:
    utc = dt.astimezone(timezone.utc)
    return (
        f"UTC={utc.strftime('%Y-%m-%d %H:%M:%S')} | "
        f"UTC-5={utc.astimezone(TZ_UTC_MINUS_5).strftime('%Y-%m-%d %H:%M:%S')} | "
        f"UTC-4={utc.astimezone(TZ_UTC_MINUS_4).strftime('%Y-%m-%d %H:%M:%S')} | "
        f"UTC+7={utc.astimezone(TZ_UTC_PLUS_7).strftime('%Y-%m-%d %H:%M:%S')}"
    )


def read_pyc(path: Path) -> dict[str, Any]:
    data = path.read_bytes()
    if len(data) < 16:
        raise ValueError(f"File too small to be a .pyc: {path}")

    magic = data[:4]
    magic_int = struct.unpack("<H", magic[:2])[0]
    flags = struct.unpack("<I", data[4:8])[0]

    # PEP 552: bit 0 of flags => hash-based; else timestamp-based
    hash_based = bool(flags & 0x1)
    source_mtime: Optional[int] = None
    source_size: Optional[int] = None
    source_hash_hex: Optional[str] = None

    if hash_based:
        source_hash_hex = data[8:16].hex()
        header_size = 16
    else:
        source_mtime, source_size = struct.unpack("<II", data[8:16])
        header_size = 16

    code = marshal.loads(data[header_size:])
    if not isinstance(code, types.CodeType):
        raise ValueError(f"Marshal payload is not a code object: {type(code)}")

    src_mtime_str = None
    if source_mtime is not None:
        try:
            src_mtime_str = dual_ts(datetime.fromtimestamp(source_mtime, tz=timezone.utc))
        except (OverflowError, OSError, ValueError):
            src_mtime_str = f"epoch={source_mtime}"

    pyc_mtime = datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc)

    return {
        "path": str(path),
        "file_size": len(data),
        "magic_hex": magic.hex(),
        "magic_int": magic_int,
        "flags": flags,
        "hash_based": hash_based,
        "source_hash_hex": source_hash_hex,
        "source_mtime": source_mtime,
        "source_mtime_dual": src_mtime_str,
        "source_size": source_size,
        "pyc_mtime_dual": dual_ts(pyc_mtime),
        "code": code,
    }


def _const_repr(c: Any) -> str:
    if isinstance(c, types.CodeType):
        return f"<code {c.co_name} args={c.co_argcount} locals={c.co_nlocals}>"
    if isinstance(c, (bytes, bytearray)):
        b = bytes(c)
        if len(b) > 64:
            return f"bytes[{len(b)}]={b[:32]!r}..."
        return f"bytes={b!r}"
    if isinstance(c, str) and len(c) > 120:
        return repr(c[:117] + "...")
    return repr(c)


def walk_code(code: types.CodeType, prefix: str = "") -> list[tuple[str, types.CodeType]]:
    out = [(prefix + code.co_name, code)]
    for c in code.co_consts:
        if isinstance(c, types.CodeType):
            out.extend(walk_code(c, prefix + code.co_name + "."))
    return out


def dump_code_safe(code: types.CodeType, out, indent: int = 0, with_dis: bool = True) -> None:
    pad = "  " * indent
    out.write(f"{pad}code: {code.co_name}\n")
    out.write(f"{pad}  filename:     {code.co_filename}\n")
    out.write(f"{pad}  firstlineno:  {code.co_firstlineno}\n")
    out.write(f"{pad}  argcount:     {code.co_argcount}  kwonly: {code.co_kwonlyargcount}  nlocals: {code.co_nlocals}\n")
    out.write(f"{pad}  stacksize:    {code.co_stacksize}  flags: {code.co_flags:#x}\n")
    out.write(f"{pad}  names:        {list(code.co_names)}\n")
    out.write(f"{pad}  varnames:     {list(code.co_varnames)}\n")
    out.write(f"{pad}  freevars:     {list(code.co_freevars)}\n")
    out.write(f"{pad}  cellvars:     {list(code.co_cellvars)}\n")
    out.write(f"{pad}  consts ({len(code.co_consts)}):\n")
    for i, c in enumerate(code.co_consts):
        out.write(f"{pad}    [{i}] {_const_repr(c)}\n")
    if with_dis:
        out.write(f"{pad}  disassembly:\n")
        try:
            import io
            buf = io.StringIO()
            dis.dis(code, file=buf)
            for line in buf.getvalue().splitlines():
                out.write(f"{pad}    {line}\n")
        except Exception as e:
            out.write(f"{pad}    <dis failed: {e}>\n")
    out.write("\n")
    for c in code.co_consts:
        if isinstance(c, types.CodeType):
            dump_code_safe(c, out, indent + 1, with_dis)


def find_pyc_files(root: Path, include_venv: bool = False) -> list[Path]:
    results: list[Path] = []
    skip_parts = {".git", "node_modules", "tr4200812"}
    if not include_venv:
        skip_parts.add(".venv")
    for p in root.rglob("*.pyc"):
        parts = set(p.parts)
        if parts & skip_parts:
            continue
        results.append(p)
    return sorted(results)


def read_source_of(pyc_path: Path) -> Optional[Path]:
    """Best-effort: map __pycache__/name.cpython-XY.pyc -> ../name.py"""
    if pyc_path.parent.name != PYCACHE:
        return None
    stem = pyc_path.name
    # name.cpython-314.pyc
    if "." in stem:
        mod = stem.split(".", 1)[0]
    else:
        mod = stem[:-4]
    candidate = pyc_path.parent.parent / f"{mod}.py"
    return candidate if candidate.is_file() else None


def inspect_one(path: Path, out, with_dis: bool = True, with_source: bool = False) -> None:
    out.write("=" * 72 + "\n")
    out.write(f"PYC: {path}\n")
    try:
        info = read_pyc(path)
    except Exception as e:
        out.write(f"ERROR: {e}\n\n")
        return

    out.write(f"  file size:       {info['file_size']} bytes\n")
    out.write(f"  magic:           {info['magic_hex']} (int={info['magic_int']})\n")
    out.write(f"  flags:           {info['flags']:#x}  hash_based={info['hash_based']}\n")
    if info["hash_based"]:
        out.write(f"  source hash:     {info['source_hash_hex']}\n")
    else:
        out.write(f"  source mtime:    {info['source_mtime_dual']}\n")
        out.write(f"  source size:     {info['source_size']}\n")
    out.write(f"  pyc mtime:       {info['pyc_mtime_dual']}\n")
    out.write("\n")

    code: types.CodeType = info["code"]
    names = walk_code(code)
    out.write(f"  nested code objects: {len(names)}\n")
    out.write(f"  top-level name:      {code.co_name}\n")
    out.write(f"  co_filename:         {code.co_filename}\n\n")

    dump_code_safe(code, out, indent=1, with_dis=with_dis)

    src = read_source_of(path)
    if with_source:
        if src and src.is_file():
            out.write("-" * 72 + "\n")
            out.write(f"SOURCE ({src}):\n")
            out.write(src.read_text(encoding="utf-8", errors="replace"))
            out.write("\n")
        else:
            out.write(f"(no matching .py source next to pyc: expected {src})\n\n")


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Load and inspect Python .pyc files (English, dual TZ stamps).")
    parser.add_argument("paths", nargs="*", type=Path, help=".pyc file(s) or directories to scan")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent, help="Project root when scanning")
    parser.add_argument("--dis", action="store_true", default=True, help="Include disassembly (default on)")
    parser.add_argument("--no-dis", action="store_true", help="Skip disassembly")
    parser.add_argument("--source", action="store_true", help="Also print matching .py source if present")
    parser.add_argument("--list", action="store_true", help="Only list found .pyc files and exit")
    parser.add_argument("--include-venv", action="store_true", help="Include .venv when scanning directories")
    parser.add_argument("--out", type=Path, default=None, help="Write report to file instead of stdout")
    args = parser.parse_args(argv)

    with_dis = not args.no_dis
    targets: list[Path] = []

    if args.paths:
        for p in args.paths:
            p = p.resolve()
            if p.is_dir():
                targets.extend(find_pyc_files(p, include_venv=args.include_venv))
            elif p.is_file():
                targets.append(p)
            else:
                print(f"WARN: not found: {p}", file=sys.stderr)
    else:
        targets = find_pyc_files(args.root.resolve(), include_venv=args.include_venv)

    # de-dup preserve order
    seen = set()
    uniq: list[Path] = []
    for t in targets:
        if t not in seen:
            seen.add(t)
            uniq.append(t)
    targets = uniq

    if args.list:
        for t in targets:
            print(t)
        print(f"Total: {len(targets)}")
        return 0

    if not targets:
        print("No .pyc files found.", file=sys.stderr)
        return 1

    import io
    buf = io.StringIO() if args.out else sys.stdout

    now = datetime.now(timezone.utc)
    buf.write("PYC LOADER REPORT — English mode\n")
    buf.write(f"Scan: {dual_ts(now)}\n")
    buf.write(f"Files: {len(targets)}\n")
    buf.write("\n")

    for t in targets:
        inspect_one(t, buf, with_dis=with_dis, with_source=args.source)

    if args.out:
        args.out.write_text(buf.getvalue(), encoding="utf-8")
        print(f"Wrote: {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
