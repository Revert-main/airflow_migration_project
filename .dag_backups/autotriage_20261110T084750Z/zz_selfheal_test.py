"""Deliberately broken import - verifies the auto-repair chain end to end.

Safe mode (dag_discovery_safe_mode=True) skips files with no "airflow" text,
so this file MUST mention airflow to be parsed at all. Once parsed, the
nonexistent import raises -> importErrors entry -> import_error_doctor cannot
fix it (unknown rule) -> auto_error_triage sends it to opencode.

Delete after the chain is verified.
"""
from airflow.sdk import dag  # noqa: F401
from nonexistent_xyz import nope  # noqa: F401
