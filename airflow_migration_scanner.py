"""Report common Apache Airflow 2.11 and 3 migration incompatibilities.

Usage:
    airflow_migration_scanner.py dags
    airflow_migration_scanner.py dags --fail-on-findings 1
    airflow_migration_scanner.py dags --json out/findings.json

The scanner never modifies a DAG. It only highlights patterns that need a
manual compatibility review before deployment.

Exit codes: 0 = clean, 1 = bad target, 2 = findings >= --fail-on-findings.
Without --fail-on-findings it always exits 0, which is why the UI buttons and
the old DAG wrapper could never go red.
"""

from __future__ import annotations

import argparse
import ast
import io
import json
import re
import sys
import tokenize
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path


@dataclass(frozen=True)
class Check:
    identifier: str
    pattern: re.Pattern[str]
    message: str


CHECKS = (
    Check(
        "AF3-IMPORT",
        # The trailing \b matters: without it `models\.dag` matched the prefix of
        # `airflow.models.dagbag`, so importing DagBag (which is still correct on
        # Airflow 3 - there is no airflow.sdk.dagbag) was reported as a finding on
        # every run. Each alternative must end at a word boundary.
        re.compile(
            r"airflow\.(?:models\.dag\b|models\.baseoperator\b|utils\.task_group\b|datasets\b|models\.variable\b|operators\.(?:bash|python)\b)"
        ),
        "Airflow 3 import may need an SDK or standard-provider replacement.",
    ),
    Check(
        "AF3-DATASET",
        re.compile(r"\bDataset\s*\("),
        "Replace Dataset with airflow.sdk.Asset for Airflow 3.",
    ),
    Check(
        "AF3-METADATA-DB",
        re.compile(r"(?:@provide_session|airflow\.utils\.session)"),
        "Direct Airflow metadata database access is unsupported in Airflow 3.",
    ),
    Check(
        "AF3-SUBDAG",
        re.compile(r"\bSubDagOperator\b"),
        "SubDagOperator is removed in Airflow 3; use TaskGroup instead.",
    ),
    Check(
        "AF3-SLA",
        re.compile(r"\bsla\s*="),
        "SLAs are removed in Airflow 3.",
    ),
    Check(
        "AF3-CONTEXT",
        re.compile(
            r"\b(?:execution_date|next_execution_date|next_ds|next_ds_nodash|"
            r"prev_execution_date|prev_ds|prev_ds_nodash|yesterday_ds|"
            r"yesterday_ds_nodash|tomorrow_ds|tomorrow_ds_nodash|"
            r"prev_execution_date_success|triggering_dataset_events)\b"
        ),
        "Deprecated Airflow context variable; use the Airflow 3 replacement.",
    ),
    Check(
        "AF211-DESCRIPTION-HTML",
        re.compile(r"(?:doc_md|description)\s*=.*[<>]"),
        "Raw HTML in descriptions is escaped by default from Airflow 2.11.",
    ),
    Check(
        "AF211-TEARDOWN",
        re.compile(r"\bas_teardown\b"),
        "Confirm this teardown task is idempotent when a DAG fails.",
    ),
    Check(
        "AF211-PENDULUM",
        re.compile(r"pendulum\.(?:Period|period)"),
        "Use pendulum.Interval or pendulum.interval with Pendulum 3.",
    ),
    Check(
        "PROVIDER-SSH-TIMEOUT",
        re.compile(r"SSHHook\s*\([^)]*\btimeout\s*="),
        "SSHHook timeout was removed; use conn_timeout.",
    ),
    Check(
        "PROVIDER-SIMPLE-HTTP",
        re.compile(r"\bSimpleHttpOperator\b"),
        "Replace SimpleHttpOperator with HttpOperator.",
    ),
    Check(
        "PROVIDER-REMOVED-GOOGLE",
        re.compile(
            r"\b(?:BigQueryExecuteQueryOperator|BigQueryCreateEmptyTableOperator|"
            r"BigQueryCreateExternalTableOperator|AutoML(?:TrainModel|Predict|CreateDataset|BatchPredict)Operator|"
            r"CreateDataPipelineOperator|RunDataPipelineOperator|LifeSciencesRunPipelineOperator|ADLSToGCSOperator)\b"
        ),
        "This Google provider operator needs a migration review for newer providers.",
    ),
)


def python_files(target: Path) -> list[Path]:
    if target.is_file():
        return [target] if target.suffix == ".py" else []
    return sorted(path for path in target.rglob("*.py") if path.is_file())


def _effective_lines(lines: list[str]) -> list[str]:
    """The lines with comments and docstrings removed, same length as input.

    A pattern quoted inside a comment or docstring is not an import: measured
    2026-12-12, plugins/whatisthis_plugin.py:15 spelled the removed
    ``airflow.models.baseoperator`` import in prose while line 20 correctly
    imports from ``airflow.sdk`` -- the scanner flagged the explanation.
    Comment text is cut at its column (code before it still scans); docstring
    lines are blanked. Falls back to the raw lines if the file does not parse.
    """
    out = list(lines)
    text = "\n".join(lines) + "\n"
    try:
        for tok in tokenize.generate_tokens(io.StringIO(text).readline):
            if tok.type == tokenize.COMMENT:
                ln, col = tok.start
                if 1 <= ln <= len(out):
                    out[ln - 1] = out[ln - 1][:col]
    except (tokenize.TokenError, IndentationError, SyntaxError):
        pass
    try:
        tree = ast.parse(text)
    except SyntaxError:
        return out
    for node in ast.walk(tree):
        if isinstance(node, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            body = getattr(node, "body", [])
            if (
                body
                and isinstance(body[0], ast.Expr)
                and isinstance(body[0].value, ast.Constant)
                and isinstance(body[0].value.value, str)
            ):
                doc = body[0].value
                for n in range(doc.lineno, (doc.end_lineno or doc.lineno) + 1):
                    if 1 <= n <= len(out):
                        out[n - 1] = ""
    return out


def scan_file(path: Path, root: Path) -> tuple[int, list[dict]]:
    findings = 0
    records: list[dict] = []
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except UnicodeDecodeError:
        print(f"SKIP {path}: not UTF-8 text", file=sys.stderr)
        return findings, records

    display_path = path.relative_to(root) if root.is_dir() else path
    effective = _effective_lines(lines)
    for line_number, line in enumerate(lines, start=1):
        for check in CHECKS:
            if check.pattern.search(effective[line_number - 1]):
                print(f"{display_path}:{line_number}: [{check.identifier}] {check.message}")
                print(f"  {line.strip()}")
                findings += 1
                records.append(
                    {
                        "file": str(display_path).replace("\\", "/"),
                        "line": line_number,
                        "identifier": check.identifier,
                        "message": check.message,
                        "source": line.strip()[:300],
                    }
                )
    return findings, records


def scan_files(files: list[Path], root: Path) -> tuple[int, list[dict]]:
    """Scan every file, printing as it goes. Returns (total findings, records)."""
    total = 0
    all_records: list[dict] = []
    for path in files:
        found, records = scan_file(path, root)
        total += found
        all_records.extend(records)
    return total, all_records


def main() -> int:
    # Frozen builds on Windows default stdout to cp1252 and crash printing a
    # finding whose path/line leaves that codepage (measured 2026-12-12 with
    # the old dist exe). UTF-8 with replacement keeps the report alive.
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="backslashreplace")
        except Exception:  # noqa: BLE001 -- stream may not support it
            pass
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", type=Path, help="DAG file or directory to scan")
    parser.add_argument(
        "--fail-on-findings",
        type=int,
        default=0,
        metavar="N",
        help="exit non-zero when the finding count is >= N (0 = never, the default)",
    )
    parser.add_argument(
        "--json",
        type=Path,
        default=None,
        help="also write the findings to this path as JSON",
    )
    args = parser.parse_args()

    target = args.target.resolve()
    if not target.exists():
        parser.error(f"target does not exist: {args.target}")

    files = python_files(target)
    if not files:
        print(f"No Python DAG files found in {target}", file=sys.stderr)
        return 1

    findings, records = scan_files(files, target)
    print(f"\nScanned {len(files)} file(s); found {findings} potential migration issue(s).")

    if args.json:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(
            json.dumps(
                {
                    "generated": datetime.now().isoformat(),
                    "target": str(target),
                    "files_scanned": len(files),
                    "finding_count": findings,
                    "findings": records,
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        print(f"Wrote {args.json}")

    # Historically this always returned 0, so a DAG that only checked the return
    # code could never fail. Opt in with --fail-on-findings.
    if args.fail_on_findings and findings >= args.fail_on_findings:
        print(
            f"{findings} finding(s) >= threshold {args.fail_on_findings}",
            file=sys.stderr,
        )
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
