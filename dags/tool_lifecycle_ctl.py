# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.257019
"""Control tool for DAG tool lifecycle: check, stage/bump upgrades, sync support files.

Modifies only manifest metadata (JSON). Never auto-applies code upgrades.
Safe usage (examples):
  python dags/tool_lifecycle_ctl.py check --display text
  python dags/tool_lifecycle_ctl.py show --tool infinity_gcs_deploy
  python dags/tool_lifecycle_ctl.py stage --tool <name> --to 1.2.0
  python dags/tool_lifecycle_ctl.py bump  --tool <name> --to 1.2.0
  python dags/tool_lifecycle_ctl.py sync
"""
from __future__ import annotations

__version__ = "1.0.0"

import argparse
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import tool_lifecycle as tl  # noqa: E402

ROOT = HERE.parent
SUPPORT = HERE / "tool_lifecycle_support"
DATA_LC = ROOT / "data" / "tool_lifecycle"


def _load(path: Path) -> dict:
    m, notes = tl.load_manifest(path)
    for n in notes:
        print(f"note: {n}")
    return m


def _save(m: dict, path: Path) -> None:
    tl.save_manifest(m, path)
    print(f"saved: {path}")


def cmd_check(args) -> int:
    out = tl.run_tool_check(args.manifest, write=not args.no_write, out_dir=args.out_dir)
    sys.stdout.write(tl.render_display(out, args.display))
    return 0 if out.get("ok") else 1


def cmd_show(args) -> int:
    m = _load(Path(args.manifest))
    tools = m.get("tools") or []
    if args.tool:
        tools = [t for t in tools if t.get("name") == args.tool or t.get("file") == args.tool]
    print(json.dumps(tools if args.tool else {"count": len(tools), "tools": tools}, indent=2, ensure_ascii=False))
    return 0 if tools else 2


def _find_tool(m: dict, key: str) -> dict:
    for t in m.get("tools") or []:
        if t.get("name") == key or t.get("file") == key:
            return t
    raise SystemExit(f"tool not found: {key}")


def cmd_stage(args) -> int:
    mp = Path(args.manifest)
    m = _load(mp)
    t = _find_tool(m, args.tool)
    old = t.get("available_version")
    t["available_version"] = args.to
    _save(m, mp)
    if args.sync:
        cmd_sync(argparse.Namespace(manifest=str(mp)))
    print(json.dumps({"action": "stage", "tool": t.get("name"), "available_version": {"from": old, "to": args.to}}, indent=2))
    return 0


def cmd_bump(args) -> int:
    mp = Path(args.manifest)
    m = _load(mp)
    t = _find_tool(m, args.tool)
    old = t.get("current_version")
    t["current_version"] = args.to
    if args.clear_available:
        t["available_version"] = None
    _save(m, mp)
    if args.sync:
        cmd_sync(argparse.Namespace(manifest=str(mp)))
    print(json.dumps({"action": "bump", "tool": t.get("name"), "current_version": {"from": old, "to": args.to}, "available_version": t.get("available_version")}, indent=2))
    return 0


def cmd_sync(args) -> int:
    mp = Path(args.manifest)
    SUPPORT.mkdir(exist_ok=True)
    DATA_LC.mkdir(parents=True, exist_ok=True)
    # manifest: data -> support
    if mp.exists():
        shutil.copy2(mp, SUPPORT / "dag_tool_manifest.json")
        print(f"synced manifest -> {SUPPORT / 'dag_tool_manifest.json'}")
    for n in ["input_spec.json", "output_spec.json", "README.md"]:
        src = DATA_LC / n
        if src.exists():
            shutil.copy2(src, SUPPORT / n)
            print(f"synced {n} -> {SUPPORT / n}")
    # copy code helper presence note (io_contract lives in support already)
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--manifest", default=str(tl.MANIFEST_PATH))
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("check", help="run continuous check (plan-only)")
    p.add_argument("--out-dir", default=str(tl.LIFECYCLE_DIR))
    p.add_argument("--display", choices=["json", "text", "markdown"], default="text")
    p.add_argument("--no-write", action="store_true")
    p.set_defaults(func=cmd_check)

    p = sub.add_parser("show", help="show manifest tool(s)")
    p.add_argument("--tool")
    p.set_defaults(func=cmd_show)

    p = sub.add_parser("stage", help="stage an upgrade (set available_version)")
    p.add_argument("--tool", required=True)
    p.add_argument("--to", required=True, dest="to")
    p.add_argument("--sync", action="store_true")
    p.set_defaults(func=cmd_stage)

    p = sub.add_parser("bump", help="record an applied version (set current_version)")
    p.add_argument("--tool", required=True)
    p.add_argument("--to", required=True, dest="to")
    p.add_argument("--keep-available", action="store_false", dest="clear_available")
    p.add_argument("--sync", action="store_true")
    p.set_defaults(func=cmd_bump, clear_available=True)

    p = sub.add_parser("sync", help="sync manifest/specs to dags/tool_lifecycle_support")
    p.set_defaults(func=cmd_sync)

    args = ap.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
