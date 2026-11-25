# DAG tool lifecycle (input / output / display + continuous upgrade)

This folder holds the contracts and the latest report produced by the DAG tool
lifecycle framework (`dags/tool_lifecycle.py`, DAG `tool_lifecycle_check`).

## What "continuous upgrade" means here

- The checker runs on demand or on a schedule and compares each tracked tool's
  `current_version` (manifest) with `available_version` (staged upgrade) and the
  observed file state. It **never auto-applies** upgrades (`apply_mode: plan-only`).
- To stage an upgrade: set `available_version` for a tool in
  `data/dag_tool_manifest.json` and (when ready) update the tool file + bump
  `current_version`. The next check reports the plan until applied.
- File-observed `__version__` (if a tool defines it) is reported alongside the
  manifest version so mismatches are visible.

## Modes (must match real work)

- **Input modes** (`input_spec.json`): `params` (default, in-process/dag_run.conf),
  `json_file`, `stdin_json`, `manifest`. A tool declares which it supports.
- **Output modes** (`output_spec.json`): `json_file` (canonical), `stdout_json`,
  `artifact_dir`. Outputs are schema + version stamped and carry `ok/errors/artifacts`.
- **Display modes**: `json` (lossless), `text` (log/terminal), `markdown` (report/review).
  Display is always rendered from output, never invented.

## Files

- `../dag_tool_manifest.json` — tracked tools, versions, policies, supported modes.
- `input_spec.json`, `output_spec.json` — contracts.
- `latest.json`, `latest.txt`, `latest.md` — latest check output/display (written by the checker).

## Run

- DAG: trigger `tool_lifecycle_check` (or let its schedule run).
- CLI (Airflow venv, from project or WSL): `python dags/tool_lifecycle.py --display text`

Measured on 2026-11-08 (Airflow 3.3.2, host 192.168.1.10). No secrets stored here.
