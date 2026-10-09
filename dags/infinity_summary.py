"""Shared result-summary helper for the infinity_* DAGs.

Every one of these DAGs answers the same question - "what did the run actually
find?" - and until now the answer only existed as scattered `print()` lines in
the task log, which means you have to open four task logs to learn whether
anything was wrong.

`summarise()` renders one verdict block, prints it to the task log, and writes
it as both Markdown and JSON under infinity_memory/airflow_health/summaries/.
`verdict()` picks the word (PASS / WARN / FAIL) so that a glance at the summary
file is enough.

This module is a library, not a DAG - it deliberately has no dag_id.
"""

from __future__ import annotations

import datetime
import json
import os
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
SUMMARY_DIR = PROJECT_ROOT / "infinity_memory" / "airflow_health" / "summaries"

PASS = "PASS"
WARN = "WARN"
FAIL = "FAIL"

_ICON = {PASS: "[ OK ]", WARN: "[WARN]", FAIL: "[FAIL]"}


def verdict(*checks) -> str:
    """Roll several per-item verdicts into one overall verdict.

    Each check is either a string in (PASS, WARN, FAIL) or a (verdict, label)
    pair. FAIL anywhere wins, then WARN, else PASS.
    """
    flat = [c[0] if isinstance(c, tuple) else c for c in checks]
    if FAIL in flat:
        return FAIL
    if WARN in flat:
        return WARN
    return PASS


def _row(label: str, value) -> str:
    text = str(value)
    if len(text) > 90:
        text = text[:87] + "..."
    return f"    {label:<34} {text}"


def summarise(dag_id: str, headline: str, rows: dict, overall: str = PASS, notes=None) -> dict:
    """Print a verdict block, write Markdown + JSON, and return the payload.

    rows   - ordered mapping of label -> value; keep it short, this is read on a
             phone-sized log panel.
    overall - one of PASS / WARN / FAIL.
    notes  - list of extra lines printed under the table (remediation hints).
    """
    SUMMARY_DIR.mkdir(parents=True, exist_ok=True)
    now = datetime.datetime.now()
    stamp = now.strftime("%Y%m%d-%H%M%S")

    lines = [
        "=" * 66,
        f"  {_ICON[overall]}  {dag_id}",
        f"  {now.strftime('%Y-%m-%d %H:%M:%S')}   overall: {overall}",
        "=" * 66,
        f"  {headline}",
        "",
    ]
    for label, value in rows.items():
        lines.append(_row(label, value))
    if notes:
        lines.append("")
        lines.append("  notes:")
        for n in notes:
            lines.append(f"    - {n}")

    warn = [l for l, v in rows.items() if isinstance(v, str) and v.startswith("[FAIL]")]
    lines.append("")
    lines.append(f"  RESULT: {overall}" + (f"  ({len(warn)} failing check(s))" if warn else ""))
    lines.append("=" * 66)
    block = "\n".join(lines)

    print(block)

    md_path = SUMMARY_DIR / f"{dag_id}-{stamp}.md"
    md_path.write_text(block + "\n", encoding="utf-8")
    latest = SUMMARY_DIR / "latest.md"
    latest.write_text(block + "\n", encoding="utf-8")

    payload = {
        "dag_id": dag_id,
        "generated": now.isoformat(),
        "overall": overall,
        "headline": headline,
        "rows": {k: str(v) for k, v in rows.items()},
        "notes": list(notes or []),
    }
    json_path = SUMMARY_DIR / f"{dag_id}-{stamp}.json"
    json_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    (SUMMARY_DIR / "latest.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")

    print(f"summary written: {md_path}")
    print(f"latest summary : {latest}")
    return payload
