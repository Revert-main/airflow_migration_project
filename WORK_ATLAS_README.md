# Work Atlas Tool

A self-contained, offline program that digs out every work file in a project,
audits where the keys live, and publishes a browsable atlas (HTML) plus a
machine-readable manifest. No network, no GCP, no cloud billing.

## Features (inspired by repomix / gitingest / code2prompt)

- Token estimate per file + total (size/4 heuristic, labelled as estimated).
- `.gitignore`-aware scanning (best-effort pattern matching).
- Secret/key audit (metadata only, never values) with per-key reference map.
- Pending-marker scan (TODO/FIXME/HACK/XXX/BUG/NOTE) with file:line samples.
- Multi-format output: JSON, CSV, Markdown, self-contained HTML.
- Thai/English UI toggle + code-rain backdrop (offline, no CDN).
- Watch mode for auto-rebuild on changes.
- Config via `.work_atlas.json` (exclude_dirs, etc.).
- CI-friendly: exit codes, machine-readable JSON, `--quiet`.
- Portal integration: auto-sync to `pages/showcase/` + catalog refresh.
- Full offline: no network, no GCP, no billing.

## Quick start

```
python work_atlas_tool.py            # full pipeline
# or
run_work_atlas.bat
```

## Commands

| Command | What it does |
|---|---|
| `scan`   | Walk the project and refresh `file_inventory.json` (counts, sizes, languages, extensions). |
| `audit`  | Find key/secret files (metadata only) and map them to the work that uses them. |
| `todo`   | Scan source for `TODO/FIXME/HACK/XXX/BUG/NOTE` markers. |
| `build`  | Regenerate `deploy_out/work_atlas/index.html` + `report.json`. |
| `sync`   | Copy the atlas to the portal (`pages/showcase/work_atlas/`) and refresh `catalog.json`. |
| `watch`  | Poll for file changes and auto-rebuild (Ctrl+C to stop). |
| `status` | Print whether each artifact is present. |
| `all`    | Run scan -> audit -> todo -> build -> sync (default). |

## Options

| Flag | Effect |
|---|---|
| `-q, --quiet`   | Suppress console output (errors only). |
| `-v, --verbose` | Debug-level logging. |

## Artifacts produced

- `deploy_out/work_atlas/index.html` - offline single-file atlas (Thai/English toggle, code-rain backdrop).
- `deploy_out/work_atlas/report.json` - machine-readable summary (verdict, counts).
- `deploy_out/work_atlas/key_manifest.json` - key inventory (metadata only, no secret values).
- `deploy_out/work_atlas/key_audit.md` - human table + per-key references.
- `deploy_out/work_atlas/todo_report.json` - pending-marker scan.
- `pages/showcase/work_atlas/` - portal copy (auto-synced).
- `deploy_out/work_atlas/tool.log` - run log.

## Safety

- Secret values are never copied or printed. Only paths, kinds, sizes, sha256, field names and
  non-secret identifiers (e.g. a service-account `client_email`) are stored.
- No network requests, no GCP calls, no billing.

## Configuration

Create `.work_atlas.json` in the project root to customize exclusions:

```json
{ "exclude_dirs": [".venv", "node_modules"], "max_file_size": 2000000 }
```

## Exit codes

- `0` success
- `1` failure (see `tool.log`)

## Files

- `work_atlas_tool.py` - the program (CLI).
- `make_atlas.py` - atlas HTML generator.
- `key_audit.py` - key inventory.
- `todo_scan.py` - pending-marker scanner.
- `gs_inventory.ps1` - file inventory (PowerShell).
- `run_work_atlas.bat` - Windows launcher.
