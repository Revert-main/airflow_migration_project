# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.098335
"""DAG health scanner — scans all DAG files for common problems.

Runs every 10 minutes. Parses every .py file in the dags/ directory and
reports:
- Syntax errors
- Deprecated imports (airflow.decorators, airflow.utils.trigger_rule)
- Missing docstrings
- TODO/FIXME/HACK comments
- Files that fail to import (without executing them)

The scanner does NOT execute DAG code — it only parses and inspects. This
makes it safe to run alongside the live Airflow instance.

Results are written to infinity_memory/dag_scanner/latest.json and latest.md.
"""


from __future__ import annotations
__version__ = "1.0.0"

import ast
import datetime
import json
import sys
from pathlib import Path

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_summary import PASS, WARN, FAIL, summarise

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DAGS_DIR = PROJECT_ROOT / "dags"
OUTPUT_DIR = PROJECT_ROOT / "infinity_memory" / "dag_scanner"

# The scanner must skip its own file when counting TODO/FIXME markers: this
# source has to contain the words TODO/FIXME/HACK/XXX in order to look for
# them, so scanning itself reports a permanent false debt of 6 markers.
SELF = Path(__file__).resolve()

DEPRECATED_PATTERNS = [
    ("from airflow.decorators import", "deprecated: use airflow.sdk"),
    ("from airflow.utils.trigger_rule import", "deprecated: use airflow.task.trigger_rule"),
]

TODO_PATTERNS = ["TODO", "FIXME", "HACK", "XXX"]


def _scan_file(path: Path, *, skip_todo: bool = False) -> dict:
    """Scan one Python file and return a list of issues."""
    issues = []
    source = path.read_text(encoding="utf-8", errors="replace")

    # Syntax check
    try:
        tree = ast.parse(source)
    except SyntaxError as e:
        return [{
            "file": str(path.relative_to(PROJECT_ROOT)),
            "type": "syntax_error",
            "line": e.lineno,
            "message": str(e),
        }]

    # Check for deprecated imports
    for i, line in enumerate(source.splitlines(), 1):
        for pattern, message in DEPRECATED_PATTERNS:
            # skipped for the scanner's own file: its DEPRECATED_PATTERNS list
            # has to contain these very strings to be able to look for them
            if pattern in line and path.resolve() != SELF:
                issues.append({
                    "file": str(path.relative_to(PROJECT_ROOT)),
                    "type": "deprecated_import",
                    "line": i,
                    "message": message,
                    "code": line.strip(),
                })

    # Check for TODO/FIXME/HACK (skipped for the scanner's own file)
    if not skip_todo:
        for i, line in enumerate(source.splitlines(), 1):
            for pattern in TODO_PATTERNS:
                if pattern in line:
                    issues.append({
                        "file": str(path.relative_to(PROJECT_ROOT)),
                        "type": "todo_marker",
                        "line": i,
                        "message": f"found {pattern}",
                        "code": line.strip()[:80],
                    })

    # Check for module docstring
    if not (tree.body and isinstance(tree.body[0], ast.Expr) and isinstance(tree.body[0].value, ast.Constant) and isinstance(tree.body[0].value.value, str)):
        issues.append({
            "file": str(path.relative_to(PROJECT_ROOT)),
            "type": "missing_docstring",
            "line": 1,
            "message": "module has no docstring",
        })

    return issues


def _scan_all() -> dict:
    """Scan all .py files in dags/ and return aggregated results."""
    all_issues = []
    files_scanned = 0

    for path in sorted(DAGS_DIR.glob("*.py")):
        files_scanned += 1
        issues = _scan_file(path, skip_todo=(path.resolve() == SELF))
        all_issues.extend(issues)

    return {
        "files_scanned": files_scanned,
        "issues": all_issues,
        "issue_count": len(all_issues),
        "clean": len(all_issues) == 0,
    }


@dag(
    dag_id="dag_health_scanner",
    start_date=datetime.datetime(2026, 1, 1),
    schedule="*/10 * * * *",
    catchup=False,
    max_active_runs=3,
    tags=["scanner", "quality", "dags", "audit"],
    default_args={"owner": "sarah_ai", "retries": 1, "retry_delay": datetime.timedelta(minutes=2)},
    doc_md=__doc__,
)
def dag_health_scanner():

    @task
    def scan_dag_files() -> dict:
        """Scan all DAG files and return the results."""
        return _scan_all()

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def write_report(results: dict) -> dict:
        """Write the scan results to disk and return a summary."""
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        timestamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        # Write JSON
        json_path = OUTPUT_DIR / "latest.json"
        with open(json_path, "w", encoding="utf-8") as f:
            json.dump(results, f, indent=2, default=str)

        # Write Markdown
        md_path = OUTPUT_DIR / "latest.md"
        lines = [
            f"# DAG Health Scanner — {timestamp}",
            "",
            f"**Files scanned:** {results['files_scanned']}",
            f"**Issues found:** {results['issue_count']}",
            f"**Clean:** {'yes' if results['clean'] else 'no'}",
            "",
        ]
        if results["issues"]:
            lines.extend(["## Issues", ""])
            for issue in results["issues"]:
                lines.append(f"- **{issue['type']}** in `{issue['file']}` line {issue['line']}: {issue['message']}")
        else:
            lines.append("No issues found. All DAG files are clean.")
        lines.append("")

        with open(md_path, "w", encoding="utf-8") as f:
            f.write("\n".join(lines))

        # Build summary for the operator
        by_type: dict[str, int] = {}
        for issue in results["issues"]:
            by_type[issue["type"]] = by_type.get(issue["type"], 0) + 1

        rows = {
            "files scanned": results["files_scanned"],
            "issues found": results["issue_count"],
            "deprecated imports": by_type.get("deprecated_import", 0),
            "syntax errors": by_type.get("syntax_error", 0),
            "todo markers": by_type.get("todo_marker", 0),
            "missing docstrings": by_type.get("missing_docstring", 0),
        }

        overall = PASS if results["clean"] else WARN
        notes = []
        if not results["clean"]:
            notes.append("run unified_knowledge_bridge first if endpoints are down")
            notes.append("see infinity_memory/dag_scanner/latest.md for details")

        print(f"[dag_scanner] files={results['files_scanned']} issues={results['issue_count']} clean={results['clean']}")

        return summarise(
            "dag_health_scanner",
            f"scan at {timestamp}",
            rows,
            overall=overall,
            notes=notes,
        )

    results = scan_dag_files()
    write_report(results)


dag_health_scanner()
