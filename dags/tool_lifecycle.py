# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.256544
"""Tool lifecycle framework for DAG jobs on this box: versioning, continuous
upgrade planning, and standardized input/output/display contracts.

No Airflow imports. Safe to import from DAG files and from plain Python.
Every function that can fail returns a structured result or raises with a
message that names what to do; callers choose. Designed for the real
environment measured 2026-11-08 (Airflow 3.3.2, Celery+Postgres, WSL+Windows).

Contracts
- A *tool* is any DAG job/unit tracked in the manifest (usually a DAG file).
- *Continuous upgrade*: the checker compares manifest current/available
  versions (and observed file state) on every run and emits an upgrade plan;
  it never applies an upgrade itself.
- *Input*  (ToolInput):  mode + params + optional source, schema-stamped.
- *Output* (ToolOutput): ok + tool/version + result + artifacts + errors,
  schema-stamped, machine-readable.
- *Display* (ToolDisplay): render the same output as json | text | markdown.
"""
from __future__ import annotations

import datetime as _dt
import hashlib
import json
import os
import platform
import re
import sys
from pathlib import Path
from typing import Any

TOOLKIT_NAME = "dag-tool-lifecycle"
TOOLKIT_VERSION = "1.0.0"
__version__ = TOOLKIT_VERSION
SCHEMA_VERSION = "1.0"

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = PROJECT_ROOT / "data"
MANIFEST_PATH = DATA_DIR / "dag_tool_manifest.json"
LIFECYCLE_DIR = DATA_DIR / "tool_lifecycle"
DEFAULT_REPORT_JSON = LIFECYCLE_DIR / "latest.json"
DEFAULT_REPORT_MD = LIFECYCLE_DIR / "latest.md"
DEFAULT_REPORT_TXT = LIFECYCLE_DIR / "latest.txt"
INPUT_SPEC_PATH = LIFECYCLE_DIR / "input_spec.json"
OUTPUT_SPEC_PATH = LIFECYCLE_DIR / "output_spec.json"

_SEMVER_RE = re.compile(r"^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$")


# --------------------------------------------------------------------------- #
# time / ids
# --------------------------------------------------------------------------- #

def utc_now() -> str:
    return _dt.datetime.now(_dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def local_now() -> str:
    return _dt.datetime.now().astimezone().replace(microsecond=0).isoformat()


# --------------------------------------------------------------------------- #
# version helpers
# --------------------------------------------------------------------------- #

def parse_semver(version: str) -> tuple[int, int, int] | None:
    if not isinstance(version, str):
        return None
    m = _SEMVER_RE.match(version.strip())
    if not m:
        return None
    return int(m.group(1)), int(m.group(2)), int(m.group(3))


def cmp_version(a: str, b: str) -> int:
    """Return -1/0/1 comparing semver a vs b. Non-semver falls back to string."""
    pa, pb = parse_semver(a), parse_semver(b)
    if pa is not None and pb is not None:
        return (pa > pb) - (pa < pb)
    sa, sb = str(a), str(b)
    return (sa > sb) - (sa < sb)


def normalize_version(raw: Any, fallback: str = "0.0.0") -> str:
    if raw is None:
        return fallback
    s = str(raw).strip()
    return s if s else fallback


# --------------------------------------------------------------------------- #
# manifest I/O (safe, never raises on a missing/corrupt file -> returns report)
# --------------------------------------------------------------------------- #

def _default_manifest() -> dict[str, Any]:
    return {
        "schema_version": SCHEMA_VERSION,
        "toolkit": {"name": TOOLKIT_NAME, "version": TOOLKIT_VERSION},
        "generated_at": utc_now(),
        "measured_on": {
            "host": platform.node(),
            "platform": platform.platform(),
            "python": sys.version.split()[0],
        },
        "policies": {
            "default_upgrade_policy": "manual-review",
            "check_mode": "continuous",
            "apply_mode": "plan-only",
            "supported_input_modes": ["params", "json_file", "stdin_json", "manifest"],
            "supported_output_modes": ["json_file", "stdout_json", "artifact_dir"],
            "supported_display_modes": ["json", "text", "markdown"],
        },
        "tools": [],
    }


def load_manifest(path: Path | str = MANIFEST_PATH) -> tuple[dict[str, Any], list[str]]:
    p = Path(path)
    notes: list[str] = []
    if not p.exists():
        notes.append(f"manifest missing: {p} (using defaults; create/seed it to track tools)")
        return _default_manifest(), notes
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            return _default_manifest(), [f"manifest not a JSON object: {p}"]
        data.setdefault("schema_version", SCHEMA_VERSION)
        data.setdefault("tools", [])
        data.setdefault("policies", _default_manifest()["policies"])
        return data, notes
    except Exception as exc:  # noqa: BLE001
        return _default_manifest(), [f"manifest unreadable ({p}): {exc}"]


def save_manifest(manifest: dict[str, Any], path: Path | str = MANIFEST_PATH) -> Path:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    manifest = dict(manifest)
    manifest["generated_at"] = utc_now()
    tmp = p.with_suffix(p.suffix + ".tmp")
    text = json.dumps(manifest, indent=2, ensure_ascii=False, sort_keys=False) + "\n"
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, p)
    return p


# --------------------------------------------------------------------------- #
# tool observation (file-based, cheap, no execution)
# --------------------------------------------------------------------------- #

def _file_fingerprint(path: Path) -> dict[str, Any]:
    try:
        st = path.stat()
        raw = path.read_bytes()
        return {
            "exists": True,
            "path": str(path),
            "bytes": st.st_size,
            "mtime_utc": _dt.datetime.fromtimestamp(st.st_mtime, tz=_dt.timezone.utc)
            .replace(microsecond=0)
            .isoformat()
            .replace("+00:00", "Z"),
            "sha256_12": hashlib.sha256(raw).hexdigest()[:12],
        }
    except Exception as exc:  # noqa: BLE001
        return {"exists": False, "path": str(path), "error": str(exc)}


def _extract_dunder_version(path: Path) -> str | None:
    """Read __version__ = 'x.y.z' from a file without importing/executing it."""
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        return None
    m = re.search(r"(?m)^__version__\s*=\s*['\"]([^'\"]+)['\"]", text)
    return m.group(1).strip() if m else None


def observe_tool(entry: dict[str, Any]) -> dict[str, Any]:
    """Measure the current state of one manifest tool entry."""
    name = str(entry.get("name") or entry.get("id") or "unknown")
    rel = entry.get("file") or entry.get("path")
    fp: dict[str, Any] = {"exists": False, "path": None}
    observed_version = None
    if rel:
        p = (PROJECT_ROOT / rel) if not os.path.isabs(str(rel)) else Path(str(rel))
        fp = _file_fingerprint(p)
        if fp.get("exists"):
            observed_version = _extract_dunder_version(p)
    current = normalize_version(entry.get("current_version"), "0.0.0")
    available = entry.get("available_version")
    available_n = normalize_version(available, current) if available is not None else None
    upgrade_available = bool(available_n is not None and cmp_version(current, available_n) < 0)
    return {
        "name": name,
        "type": entry.get("type", "dag_tool"),
        "file": rel,
        "current_version": current,
        "observed_file_version": observed_version,
        "available_version": available_n,
        "upgrade_available": upgrade_available,
        "upgrade_policy": entry.get("upgrade_policy") or "manual-review",
        "input_modes": entry.get("input_modes") or [],
        "output_modes": entry.get("output_modes") or [],
        "display_modes": entry.get("display_modes") or [],
        "file_state": fp,
    }


# --------------------------------------------------------------------------- #
# upgrade planning (continuous check, plan-only; never mutates tool files)
# --------------------------------------------------------------------------- #

def build_upgrade_plan(manifest: dict[str, Any]) -> dict[str, Any]:
    tools = manifest.get("tools") or []
    observed = [observe_tool(t) for t in tools if isinstance(t, dict)]
    upgrades = [t for t in observed if t["upgrade_available"]]
    missing_files = [t for t in observed if not t.get("file_state", {}).get("exists")]
    missing_io = [
        t
        for t in observed
        if not (t["input_modes"] and t["output_modes"] and t["display_modes"])
    ]
    version_mismatch = [
        t
        for t in observed
        if t.get("observed_file_version")
        and cmp_version(normalize_version(t["observed_file_version"]), t["current_version"]) != 0
    ]
    plan_steps = []
    for t in upgrades:
        plan_steps.append(
            {
                "action": "upgrade",
                "tool": t["name"],
                "from": t["current_version"],
                "to": t["available_version"],
                "policy": t["upgrade_policy"],
                "apply": "manual-review (plan-only; this checker never auto-applies)",
            }
        )
    for t in missing_io:
        plan_steps.append(
            {
                "action": "add-io-contract",
                "tool": t["name"],
                "missing": [
                    k
                    for k, v in (
                        ("input_modes", t["input_modes"]),
                        ("output_modes", t["output_modes"]),
                        ("display_modes", t["display_modes"]),
                    )
                    if not v
                ],
                "apply": "define input/output/display modes in the manifest and tool",
            }
        )
    return {
        "checked_at": utc_now(),
        "tool_count": len(observed),
        "upgrade_available_count": len(upgrades),
        "missing_file_count": len(missing_files),
        "io_contract_gap_count": len(missing_io),
        "version_mismatch_count": len(version_mismatch),
        "upgrades": upgrades,
        "missing_files": missing_files,
        "io_contract_gaps": missing_io,
        "version_mismatches": version_mismatch,
        "plan": plan_steps,
        "continuous": True,
        "apply_mode": "plan-only",
        "tools": observed,
    }


# --------------------------------------------------------------------------- #
# Input / Output / Display contracts
# --------------------------------------------------------------------------- #

def make_input(
    tool: str,
    params: dict[str, Any] | None = None,
    *,
    mode: str = "params",
    source: str | None = None,
) -> dict[str, Any]:
    return {
        "schema_version": SCHEMA_VERSION,
        "kind": "ToolInput",
        "tool": tool,
        "mode": mode,  # params | json_file | stdin_json | manifest
        "source": source,
        "params": params or {},
        "received_at": utc_now(),
    }


def make_output(
    tool: str,
    result: Any = None,
    *,
    ok: bool = True,
    version: str | None = None,
    errors: list[str] | None = None,
    artifacts: list[dict[str, Any]] | None = None,
    display_hints: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return {
        "schema_version": SCHEMA_VERSION,
        "kind": "ToolOutput",
        "tool": tool,
        "tool_version": version,
        "toolkit": {"name": TOOLKIT_NAME, "version": TOOLKIT_VERSION},
        "ok": bool(ok),
        "result": result,
        "artifacts": artifacts or [],
        "errors": errors or [],
        "display_hints": display_hints or {},
        "produced_at": utc_now(),
    }


def render_display(output: dict[str, Any], mode: str = "text") -> str:
    """Render a ToolOutput/plan as json | text | markdown."""
    mode = (mode or "text").lower()
    if mode == "json":
        return json.dumps(output, indent=2, ensure_ascii=False) + "\n"
    if mode == "markdown":
        return _render_markdown(output)
    return _render_text(output)


def _render_text(out: dict[str, Any]) -> str:
    lines = []
    kind = out.get("kind", "output")
    lines.append(f"[{kind}] tool={out.get('tool','-')} ok={out.get('ok')} at={out.get('produced_at') or out.get('checked_at') or utc_now()}")
    res = out.get("result") or out
    if isinstance(res, dict):
        for k in ("tool_count", "upgrade_available_count", "missing_file_count", "io_contract_gap_count", "version_mismatch_count", "continuous", "apply_mode"):
            if k in res:
                lines.append(f"  {k}: {res[k]}")
        plan = res.get("plan") or []
        if plan:
            lines.append("  plan:")
            for step in plan:
                lines.append(f"    - [{step.get('action')}] {step.get('tool')} {step.get('from','')} -> {step.get('to','')} ({step.get('apply','')})")
        elif res.get("upgrade_available_count") == 0 and "tool_count" in res:
            lines.append("  plan: (none - all tracked tools up to date or plan-only)")
    errs = out.get("errors") or []
    for e in errs:
        lines.append(f"  ERROR: {e}")
    return "\n".join(lines) + "\n"


def _render_markdown(out: dict[str, Any]) -> str:
    res = out.get("result") or out
    ok = out.get("ok")
    checked = res.get("checked_at") or out.get("produced_at") or utc_now()
    lines = [
        f"# Tool lifecycle report",
        "",
        f"- generated: `{checked}`",
        f"- toolkit: `{TOOLKIT_NAME} {TOOLKIT_VERSION}` (schema `{SCHEMA_VERSION}`)",
        f"- ok: `{ok}`",
        "",
    ]
    if isinstance(res, dict) and "tool_count" in res:
        lines += [
            "## Summary",
            "",
            f"| metric | value |",
            f"|---|---:|",
            f"| tools tracked | {res.get('tool_count', 0)} |",
            f"| upgrades available | {res.get('upgrade_available_count', 0)} |",
            f"| missing files | {res.get('missing_file_count', 0)} |",
            f"| I/O/display contract gaps | {res.get('io_contract_gap_count', 0)} |",
            f"| version mismatches | {res.get('version_mismatch_count', 0)} |",
            f"| continuous | {res.get('continuous')} |",
            f"| apply mode | {res.get('apply_mode')} |",
            "",
        ]
        plan = res.get("plan") or []
        lines.append("## Upgrade / fix plan")
        lines.append("")
        if plan:
            lines += ["| action | tool | from | to | policy/apply |", "|---|---|---:|---:|---|"]
            for s in plan:
                lines.append(
                    f"| {s.get('action','')} | {s.get('tool','')} | {s.get('from','-')} | {s.get('to','-')} | {s.get('apply') or s.get('policy','')} |"
                )
        else:
            lines.append("No upgrade actions pending (plan-only, continuous check).")
        lines.append("")
        tools = res.get("tools") or []
        if tools:
            lines.append("## Tracked tools")
            lines.append("")
            lines += ["| tool | current | available | upgrade? | file exists | I/O/display |", "|---|---:|---:|:---:|:---:|---|"]
            for t in tools:
                io = "/".join(["i" if t.get("input_modes") else "-", "o" if t.get("output_modes") else "-", "d" if t.get("display_modes") else "-"])
                lines.append(
                    f"| {t.get('name','')} | {t.get('current_version','')} | {t.get('available_version') or '-'} | {'yes' if t.get('upgrade_available') else 'no'} | {'yes' if t.get('file_state',{}).get('exists') else 'no'} | {io} |"
                )
            lines.append("")
    errs = out.get("errors") or []
    if errs:
        lines += ["## Errors", ""]
        for e in errs:
            lines.append(f"- {e}")
        lines.append("")
    return "\n".join(lines) + "\n"


# --------------------------------------------------------------------------- #
# top-level run: load manifest -> plan -> render -> (optionally) write
# --------------------------------------------------------------------------- #

def run_tool_check(
    manifest_path: Path | str = MANIFEST_PATH,
    *,
    write: bool = True,
    out_dir: Path | str = LIFECYCLE_DIR,
) -> dict[str, Any]:
    manifest, notes = load_manifest(manifest_path)
    plan = build_upgrade_plan(manifest)
    # refresh manifest runtime metadata but do not mutate tool versions/policies
    manifest["toolkit"] = {"name": TOOLKIT_NAME, "version": TOOLKIT_VERSION}
    manifest["last_check"] = {
        "checked_at": plan["checked_at"],
        "summary": {
            "tool_count": plan["tool_count"],
            "upgrade_available_count": plan["upgrade_available_count"],
            "missing_file_count": plan["missing_file_count"],
            "io_contract_gap_count": plan["io_contract_gap_count"],
        },
        "notes": notes,
    }
    out = make_output(
        tool="tool_lifecycle_check",
        result=plan,
        ok=(plan["missing_file_count"] == 0),
        version=TOOLKIT_VERSION,
        errors=[],
        artifacts=[],
        display_hints={"modes": ["json", "text", "markdown"]},
    )
    if notes:
        out["notes"] = notes

    artifacts = []
    if write:
        od = Path(out_dir)
        od.mkdir(parents=True, exist_ok=True)
        pj = od / "latest.json"
        pm = od / "latest.md"
        pt = od / "latest.txt"
        pj.write_text(render_display(out, "json"), encoding="utf-8")
        pm.write_text(render_display(out, "markdown"), encoding="utf-8")
        pt.write_text(render_display(out, "text"), encoding="utf-8")
        # persist refreshed manifest metadata (keeps tool entries intact)
        save_manifest(manifest, manifest_path)
        artifacts = [
            {"kind": "json", "path": str(pj)},
            {"kind": "markdown", "path": str(pm)},
            {"kind": "text", "path": str(pt)},
            {"kind": "manifest", "path": str(Path(manifest_path))},
        ]
        out["artifacts"] = artifacts
    out["display"] = {
        "text": render_display(out, "text"),
        "markdown": render_display(out, "markdown"),
    }
    return out


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser(description="Check DAG tool versions / I-O/display contracts (plan-only).")
    ap.add_argument("--manifest", default=str(MANIFEST_PATH))
    ap.add_argument("--out-dir", default=str(LIFECYCLE_DIR))
    ap.add_argument("--display", choices=["json", "text", "markdown"], default="text")
    ap.add_argument("--no-write", action="store_true")
    args = ap.parse_args()
    res = run_tool_check(args.manifest, write=not args.no_write, out_dir=args.out_dir)
    sys.stdout.write(render_display(res, args.display))
    raise SystemExit(0 if res.get("ok") else 1)
