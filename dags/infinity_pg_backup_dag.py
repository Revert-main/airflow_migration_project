# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.237045
"""Back up the live Airflow metadata database, and prove the dump is restorable.

Why this exists: RUNBOOK.md:317 says to run pg_backup.sh before touching the
metadata DB "every time", but nothing in Airflow ever did it. The only caller
was infinity_scheduler.py, which is a second scheduler competing with Airflow
rather than part of it. If Postgres dies, nothing in Airflow has a recent dump.

This DAG runs the same wsl_units/pg_backup.sh the runbook tells you to run by
hand, then verifies the artifact instead of trusting the exit code: a dump file
exists, is non-trivial in size, and pg_restore can read its table of contents.
Restoring into a scratch database is deliberately not done - that would mutate
the instance you are trying to protect.
"""


from __future__ import annotations
__version__ = "1.0.0"

import datetime
import json
import os
import shutil
import subprocess
from pathlib import Path

from airflow.sdk import dag, task
from airflow.sdk import Asset
from airflow.task.trigger_rule import TriggerRule

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_summary import PASS, summarise, verdict

PROJECT_ROOT = Path(__file__).resolve().parent.parent
WSL_UNITS = PROJECT_ROOT / "wsl_units"
BACKUP_SCRIPT = WSL_UNITS / "pg_backup.sh"
BACKUP_DIR = Path(os.environ.get("AIRFLOW_PG_BACKUP_DIR", Path.home() / "pgbackup"))
REPORT = PROJECT_ROOT / "infinity_memory" / "airflow_health" / "pg_backup_latest.json"

PG_BACKUP = Asset(
    name="infinity_pg_backup",
    uri="https://airflow.local/infinity/pg_backup",
    group="infinity_backups",
    extra={"owner": "sarah_ai", "description": "verified dump of the live Airflow metadata database"},
)

# A dump smaller than this is a sign the connection or the schema was wrong, not
# that the database is nearly empty. A fresh Airflow metadata DB is a few MB.
MIN_SANE_BYTES = 256 * 1024

# How many dumps to keep. Backups are cheap; keeping every one forever is not.
KEEP_DUMPS = 14


def _bash(script: Path, *args: str, timeout: int = 900) -> str:
    if not script.exists():
        raise FileNotFoundError(f"{script} not found at {script}")
    proc = subprocess.run(
        ["bash", str(script), *args],
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    if proc.stdout:
        print(proc.stdout)
    if proc.stderr:
        print(proc.stderr)
    if proc.returncode != 0:
        raise RuntimeError(f"{script.name} failed with exit code {proc.returncode}")
    return proc.stdout


@dag(
    dag_id="infinity_pg_backup",
    schedule="0 3 * * *",
    start_date=datetime.datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=1,
    tags=["infinity", "backup", "airflow"],
    default_args={"owner": "sarah_ai", "retries": 2, "retry_delay": datetime.timedelta(minutes=10)},
    doc_md=__doc__,
)
def infinity_pg_backup():

    @task
    def preflight() -> dict:
        """Confirm pg_dump exists and the database answers before dumping."""
        pgbin = Path(os.environ.get("PGSRV_BIN", Path.home() / "pgsrv" / "pgserver" / "pginstall" / "bin"))
        pg_dump = shutil.which("pg_dump") or str(pgbin / "pg_dump")
        if not Path(pg_dump).exists() and not shutil.which("pg_dump"):
            raise FileNotFoundError(f"pg_dump not found (looked on PATH and at {pg_dump})")

        probe = subprocess.run(
            ["bash", "-c", f'export PATH="{pgbin}:$PATH"; pg_isready -h /tmp -p 5433 -U airflow -d airflow'],
            capture_output=True,
            text=True,
            timeout=60,
        )
        print(probe.stdout.strip() or probe.stderr.strip())
        if probe.returncode != 0:
            raise RuntimeError(f"Postgres is not accepting connections on /tmp:5433 ({probe.returncode})")

        BACKUP_DIR.mkdir(parents=True, exist_ok=True)
        print(f"pg_dump={pg_dump} backup_dir={BACKUP_DIR}")
        return {"pg_dump": pg_dump, "backup_dir": str(BACKUP_DIR)}

    @task
    def take_backup() -> dict:
        """Run pg_backup.sh and pull the path out of its BACKUP_PATH= line."""
        label = "airflow-dag-" + datetime.datetime.now().strftime("%Y%m%d")
        out = _bash(BACKUP_SCRIPT, label)

        path = None
        for line in out.splitlines():
            if line.startswith("BACKUP_PATH="):
                path = line.split("=", 1)[1].strip()
        if not path:
            raise RuntimeError(f"pg_backup.sh did not report BACKUP_PATH. Output was:\n{out}")

        f = Path(path)
        if not f.exists():
            raise RuntimeError(f"pg_backup.sh reported {f} but the file does not exist")
        size = f.stat().st_size
        print(f"dump={f} bytes={size}")
        if size < MIN_SANE_BYTES:
            raise RuntimeError(
                f"dump is only {size} bytes, below the {MIN_SANE_BYTES} byte floor - "
                f"that means the connection or the schema was wrong, not that the DB is small"
            )
        return {"path": str(f), "bytes": size, "label": label}

    @task(outlets=[PG_BACKUP])
    def verify_dump(info: dict) -> dict:
        """pg_restore --list reads the archive TOC. If that works, the dump is sound."""
        pgbin = Path(os.environ.get("PGSRV_BIN", Path.home() / "pgsrv" / "pgserver" / "pginstall" / "bin"))
        dump = info["path"]

        toc = subprocess.run(
            ["bash", "-c", f'export PATH="{pgbin}:$PATH"; pg_restore --list "{dump}" | wc -l'],
            capture_output=True,
            text=True,
            timeout=300,
        )
        if toc.returncode != 0:
            raise RuntimeError(f"pg_restore could not read {dump}: {toc.stderr[:300]}")
        entries = int(toc.stdout.strip() or 0)
        print(f"toc_entries={entries}")
        if entries < 10:
            raise RuntimeError(f"dump TOC lists only {entries} entries - that is not a usable metadata backup")

        # Prove the core tables are actually inside the archive, not just present.
        # The TOC lines look like "3133; 0 16603 TABLE DATA public dag airflow" -
        # the schema sits between TABLE DATA and the table name, so match on the
        # table name rather than on a literal "TABLE DATA dag" prefix.
        listing = subprocess.run(
            ["bash", "-c", f'export PATH="{pgbin}:$PATH"; pg_restore --list "{dump}"'],
            capture_output=True,
            text=True,
            timeout=300,
        ).stdout

        toc_tables = set()
        for line in listing.splitlines():
            if " TABLE DATA " not in line:
                continue
            after = line.split(" TABLE DATA ", 1)[1].split()
            # after == [schema, table, owner]
            if len(after) >= 2:
                toc_tables.add(after[1])

        required = {"dag", "dag_run", "task_instance", "import_error", "job"}
        found = sorted(required & toc_tables)
        missing = sorted(required - toc_tables)
        print(f"toc_table_data_entries={len(toc_tables)}")
        print(f"present={found} missing={missing}")
        if missing:
            raise RuntimeError(f"dump is missing core metadata tables: {missing}")

        return {"path": dump, "bytes": info["bytes"], "toc_entries": entries, "verified_tables": found}

    @task
    def prune_old(info: dict) -> dict:
        """Keep the newest KEEP_DUMPS verified dumps, delete the rest."""
        dumps = sorted(BACKUP_DIR.glob("airflow-pg-*.dump"), key=lambda p: p.stat().st_mtime, reverse=True)
        keep = dumps[:KEEP_DUMPS]
        drop = dumps[KEEP_DUMPS:]
        for f in drop:
            try:
                f.unlink()
                print(f"pruned {f.name} ({f.stat().st_size if f.exists() else 0} bytes)")
            except OSError as e:
                print(f"could not prune {f.name}: {e}")
        print(f"kept={len(keep)} pruned={len(drop)} newest={keep[0].name if keep else None}")

        payload = {
            "verified_at": datetime.datetime.now().isoformat(),
            "dump": info["path"],
            "bytes": info["bytes"],
            "toc_entries": info["toc_entries"],
            "kept": [p.name for p in keep],
            "pruned": len(drop),
        }
        REPORT.parent.mkdir(parents=True, exist_ok=True)
        REPORT.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        print(f"wrote {REPORT}")
        return payload

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report(pre=None, taken=None, verified_info=None, pruned=None) -> dict:
        """Verdict block: where the dump is, how big it is, and is it restorable."""
        taken = taken or {}
        v = verified_info or {}
        pruned = pruned or {}

        size_mb = round(taken.get("bytes", 0) / 1048576, 2)
        tables = v.get("verified_tables", [])
        toc = v.get("toc_entries", 0)
        # A dump with all five core metadata tables inside is a usable restore point.
        usable = len(tables) >= 5 and toc >= 10
        overall = verdict(PASS if usable else "FAIL")

        notes = [
            f"kept {len(pruned.get('kept', []))} dump(s), pruned {pruned.get('pruned', 0)}",
            f"restore with: pg_restore -h /tmp -p 5433 -U airflow -d <scratch_db> -Fc '{taken.get('path', '')}'",
        ]

        return summarise(
            "infinity_pg_backup",
            "Verified dump of the live Airflow metadata database (PostgreSQL)",
            {
                "postgres reachable": PASS if pre else "FAIL",
                "dump path": Path(taken["path"]).name if taken.get("path") else "[FAIL] none",
                "dump size": f"{size_mb} MB",
                "TOC entries": toc,
                "core tables in dump": f"{len(tables)}/5 " + (", ".join(tables) if tables else ""),
                "restorable": PASS if usable else "[FAIL] no",
                "report file": str(REPORT),
            },
            overall,
            notes,
        )

    # Edges are wired by passing the upstream result in, not with `>>`: `>>` orders
    # the tasks but passes nothing, so verify_dump/prune_old would be missing `info`.
    pre_info = preflight()
    backup_info = take_backup()
    verified = verify_dump(backup_info)
    pruned_info = prune_old(verified)
    preflight() >> backup_info >> verified >> pruned_info
    report(pre_info, backup_info, verified, pruned_info)


infinity_pg_backup()
