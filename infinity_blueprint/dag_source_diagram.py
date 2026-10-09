#!/usr/bin/env python3
"""Read-only DAG source inventory and SVG dependency sketches.

By default read the Windows project DAG directory: locally when launched
inside the Windows project, or over SMB using wincheck when launched on the VM.
No Airflow code is imported or executed. Results are static source estimates,
not Airflow import/health or electrical drawings. On the VM, run with
~/.venvs/smb/bin/python for the Windows source.
"""

from __future__ import annotations

import argparse
import ast
import csv
import io
import json
import sys
from html import escape
from dataclasses import asdict, dataclass
from pathlib import Path


@dataclass
class DagInfo:
    dag_id: str
    filename: str
    source: str
    tasks: list[str]
    edges: list[tuple[str, str]]


def call_name(node: ast.AST) -> str:
    if isinstance(node, ast.Call):
        return call_name(node.func)
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return node.attr
    return ""


def literal_string(node: ast.AST | None) -> str | None:
    return node.value if isinstance(node, ast.Constant) and isinstance(node.value, str) else None


def dag_id_of(call: ast.Call) -> str | None:
    for kw in call.keywords:
        if kw.arg == "dag_id":
            return literal_string(kw.value)
    if call_name(call.func) == "DAG" and call.args:
        return literal_string(call.args[0])
    return None


def task_name(expr: ast.AST, aliases: dict[str, str]) -> str | None:
    if isinstance(expr, ast.Call):
        return task_name(expr.func, aliases)
    if isinstance(expr, ast.Name):
        return aliases.get(expr.id)
    return None


def flow_targets(expr: ast.AST, aliases: dict[str, str]) -> set[str]:
    """Resolve simple XCom argument references and task calls, not arbitrary Python."""
    if isinstance(expr, (ast.Name, ast.Call)):
        name = task_name(expr, aliases)
        if name:
            return {name}
    if isinstance(expr, ast.BinOp) and isinstance(expr.op, (ast.RShift, ast.LShift)):
        return flow_targets(expr.right if isinstance(expr.op, ast.RShift) else expr.left, aliases)
    return {name for child in ast.iter_child_nodes(expr)
            for name in flow_targets(child, aliases)}


def parse_source(content: str, filename: str, source: str) -> list[DagInfo]:
    tree = ast.parse(content, filename=filename)
    declared: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and call_name(node.func) in ("dag", "DAG"):
            dag_id = dag_id_of(node)
            if dag_id:
                declared.add(dag_id)
    if not declared:
        return []

    aliases: dict[str, str] = {}
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            if any(call_name(d) == "task" for d in node.decorator_list):
                aliases[node.name] = node.name
        if isinstance(node, (ast.Assign, ast.AnnAssign)):
            value = node.value
            if not isinstance(value, ast.Call):
                continue
            name = call_name(value.func)
            if name.endswith("Operator") or name in ("Sensor", "PythonOperator"):
                task_id = next((literal_string(k.value) for k in value.keywords
                                if k.arg == "task_id"), None)
                if task_id:
                    targets = node.targets if isinstance(node, ast.Assign) else [node.target]
                    for target in targets:
                        if isinstance(target, ast.Name):
                            aliases[target.id] = task_id

    edges: set[tuple[str, str]] = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.Assign, ast.AnnAssign)) and isinstance(node.value, ast.Call):
            target_names = node.targets if isinstance(node, ast.Assign) else [node.target]
            callee = task_name(node.value.func, aliases)
            if callee:
                for target in target_names:
                    if isinstance(target, ast.Name):
                        aliases[target.id] = callee

    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            callee = task_name(node.func, aliases)
            if callee:
                for argument in (*node.args, *(kw.value for kw in node.keywords)):
                    for upstream in flow_targets(argument, aliases):
                        if upstream != callee:
                            edges.add((upstream, callee))
        if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.RShift, ast.LShift)):
            left = flow_targets(node.left, aliases)
            right = flow_targets(node.right, aliases)
            for a in left:
                for b in right:
                    if a != b:
                        edges.add((a, b) if isinstance(node.op, ast.RShift) else (b, a))

    tasks = sorted(set(aliases.values()))
    # If a file defines multiple DAGs, source-level task ownership cannot be
    # determined safely without executing Airflow: omit the ambiguous graph.
    ambiguous = len(declared) > 1
    return [DagInfo(dag_id, filename, source,
                    [] if ambiguous else tasks, [] if ambiguous else sorted(edges))
            for dag_id in sorted(declared)]


def scan_local(directory: Path) -> tuple[list[DagInfo], list[str]]:
    if not directory.is_dir():
        raise RuntimeError(f"Not a DAG directory: {directory}")
    results: list[DagInfo] = []
    errors: list[str] = []
    for path in sorted(directory.glob("*.py")):
        try:
            results.extend(parse_source(path.read_text(encoding="utf-8-sig"),
                                        path.name, str(path)))
        except (SyntaxError, UnicodeError, OSError) as exc:
            errors.append(f"{path.name}: {exc}")
    return results, errors


def scan_windows() -> tuple[list[DagInfo], list[str]]:
    try:
        import smbclient  # pyright: ignore[reportMissingImports] (SMB venv only)
    except ImportError as exc:
        raise RuntimeError("SMB client is unavailable. Use ~/.venvs/smb/bin/python") from exc
    from wincheck import _register

    folder = _register() + "\\dags"
    results: list[DagInfo] = []
    errors: list[str] = []
    for entry in sorted(smbclient.scandir(folder), key=lambda e: e.name.lower()):
        if entry.is_dir() or not entry.name.endswith(".py"):
            continue
        path = folder + "\\" + entry.name
        try:
            if entry.stat().st_size > 1_000_000:
                errors.append(f"{entry.name}: skipped: larger than 1 MB")
                continue
            with smbclient.open_file(path, mode="rb") as stream:
                text = stream.read().decode("utf-8-sig")
            results.extend(parse_source(text, entry.name, path))
        except (SyntaxError, UnicodeError, OSError) as exc:
            errors.append(f"{entry.name}: {exc}")
    return results, errors


def render_diagram(dag: DagInfo, output: Path) -> None:
    """Draw labelled, directed dependencies; do not imply Airflow validated them."""
    if not dag.tasks:
        raise RuntimeError("No unambiguous task graph in this source file")
    tasks = set(dag.tasks)
    edges = [(a, b) for a, b in dag.edges if a in tasks and b in tasks]
    levels = {task: 0 for task in dag.tasks}
    # Longest upstream path determines the column. Cyclic/incomplete static
    # graphs keep their initial column and are not passed off as validated DAGs.
    for _ in dag.tasks:
        changed = False
        for before, after in edges:
            depth = levels[before] + 1
            if depth > levels[after]:
                levels[after] = depth
                changed = True
        if not changed:
            break
    else:
        raise RuntimeError("Static source dependencies contain a cycle")

    columns: dict[int, list[str]] = {}
    for task in sorted(dag.tasks):
        columns.setdefault(levels[task], []).append(task)
    box_w = max(160, min(360, 9 * max(map(len, dag.tasks)) + 24))
    gap_x, gap_y = 90, 110
    width = 100 + (box_w + gap_x) * len(columns)
    height = max(300, 150 + gap_y * max(map(len, columns.values())))
    positions: dict[str, tuple[int, int]] = {}
    for column, members in enumerate(columns.values()):
        for row, task in enumerate(members):
            positions[task] = (50 + column * (box_w + gap_x), 100 + row * gap_y)

    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
           f'viewBox="0 0 {width} {height}">',
           '<defs><marker id="arrow" markerWidth="10" markerHeight="8" refX="9" '
           'refY="4" orient="auto"><path d="M0 0L10 4L0 8Z" fill="#27659a"/>'
           '</marker></defs>',
           '<rect width="100%" height="100%" fill="#fff"/>',
           f'<text x="50" y="42" font-size="19" font-family="sans-serif">'
           f'DAG: {escape(dag.dag_id)}</text>',
           '<text x="50" y="65" font-size="12" fill="#555" font-family="sans-serif">'
           'Static source sketch; verify in Airflow before operating</text>']
    for before, after in edges:
        x1, y1 = positions[before]
        x2, y2 = positions[after]
        svg.append(f'<path d="M{x1 + box_w} {y1 + 25} L{x2 - 7} {y2 + 25}" '
                   'stroke="#27659a" stroke-width="2" fill="none" '
                   'marker-end="url(#arrow)"/>')
    for task in dag.tasks:
        x, y = positions[task]
        svg.extend((f'<rect x="{x}" y="{y}" width="{box_w}" height="50" rx="7" '
                    'fill="#eef5fb" stroke="#27659a" stroke-width="2"/>',
                    f'<text x="{x + box_w // 2}" y="{y + 30}" text-anchor="middle" '
                    f'font-size="13" font-family="sans-serif">{escape(task)}</text>'))
    svg.append('</svg>')
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text("\n".join(svg) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("scan", "list", "info", "report", "diagram"))
    parser.add_argument("dag_id", nargs="?", help="DAG ID for info or diagram")
    parser.add_argument("--local", type=Path, help="Explicit local DAG folder (default: Windows SMB)")
    parser.add_argument("--format", choices=("json", "csv", "txt"), default="json")
    parser.add_argument("--output", type=Path, help="Output for report/diagram; report defaults to stdout")
    args = parser.parse_args()
    try:
        if args.local:
            dags, errors = scan_local(args.local)
        elif sys.platform == "win32":
            dags, errors = scan_local(Path(__file__).resolve().parent.parent / "dags")
        else:
            dags, errors = scan_windows()
        if errors:
            for error in errors:
                print(f"Source error: {error}", file=sys.stderr)
        if not dags:
            raise RuntimeError("No DAG declarations found; cannot report a successful scan")
        ids = {d.dag_id: d for d in dags}
        if args.command in ("scan", "list"):
            print(f"Source-scanned {len(dags)} DAG declarations; {len(errors)} source errors")
            for dag in dags:
                print(f"{dag.dag_id}: {len(dag.tasks)} statically found tasks [{dag.filename}]")
        elif args.command == "info":
            if not args.dag_id or args.dag_id not in ids:
                raise RuntimeError(f"Unknown DAG ID: {args.dag_id}; use list")
            print(json.dumps(asdict(ids[args.dag_id]), indent=2))
        elif args.command == "diagram":
            if not args.dag_id or args.dag_id not in ids:
                raise RuntimeError(f"Unknown DAG ID: {args.dag_id}; use list")
            if not args.output or args.output.suffix.lower() != ".svg":
                raise RuntimeError("Use --output PATH.svg for an SVG diagram")
            render_diagram(ids[args.dag_id], args.output)
            print(f"Static DAG sketch: {args.output}")
        else:
            if args.format == "json":
                body = json.dumps({"basis": "static source only", "dags":
                                   [asdict(d) for d in dags], "errors": errors}, indent=2)
            elif args.format == "csv":
                stream = io.StringIO()
                writer = csv.writer(stream)
                writer.writerow(("dag_id", "filename", "source", "statically_found_tasks"))
                for dag in dags:
                    writer.writerow((dag.dag_id, dag.filename, dag.source, len(dag.tasks)))
                body = stream.getvalue()
            else:
                body = "\n".join(f"{d.dag_id}: {len(d.tasks)} tasks; {d.source}" for d in dags)
            if args.output:
                args.output.parent.mkdir(parents=True, exist_ok=True)
                args.output.write_text(body + "\n", encoding="utf-8")
                print(f"Static source report: {args.output}")
            else:
                print(body)
        return 0 if not errors else 2
    except (RuntimeError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
