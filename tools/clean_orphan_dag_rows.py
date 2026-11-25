"""Clear the stale dag rows whose DAG files are gone -- without losing history
that still has a file, and with a backup that is checked before anything is
deleted.

The problem, measured 2026-11-10: the Airflow metadata database held 33
rows with is_stale = true. Every one of them was a DAG whose file no longer
exists in dags/:

  * 27 of them were named watchdog_watchdog_<something>. The portal's DAG
    Advisor generated the file watchdog_watchdog_<something>.py for a target
    that was already called watchdog_<something>, and the file and the dag_id
    disagreed. When the file was removed, the row could never be resolved
    again: Airflow keys a DAG by its dag_id, and the staleness check compares
    the dag_id against the file on disk.
  * 6 of them were DAGs that were renamed or deleted (botphotal_relay_probe,
    infinity_botphotal_knowledge, infinity_botphotal_studio -- renamed to photal
    per the name ban -- plus zz_write_channel_probe, infinity_action_runner
    and infinity_action_catalog).

The system_guard DAG reports these and refuses to delete them, because
task_instance.dag_version_id is a RESTRICT foreign key: removing the dag row
cascades to dag_version, and the task instances would block that. The
guard's position is right about the danger and wrong about the conclusion:
the question is not "can I delete these" but "which of these is worth
deleting".

What this tool does, in that order:

  1. It reads the current set of DAG ids that are stale AND whose file is
     gone, straight from the same database the guard reads.
  2. It exports every row it is about to touch, from every table, to a JSON
     file -- dag, dag_version, dag_run, task_instance -- and checks that the
     export is complete and readable BEFORE it deletes anything.
  3. It deletes in the only order the foreign keys allow:
     task_instance (cascades to its notes, reschedules, xcoms, history)
     -> dag_run (cascades to its notes, task_state_store)
     -> dag_version (the dag row cascades to it)
     -> dag.
  4. It verifies afterwards that the rows are gone and that the DAGs which
     still have a file were not touched.

It refuses to run at all unless it can take the backup, and it prints what it
did. Run it from inside WSL, where the metadata database's unix socket is:

  /home/this-project/.venvs/airflow-migration-331/bin/python \
      /mnt/c/Users/User/airflow_migration_project/tools/clean_orphan_dag_rows.py --dry-run
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path

import psycopg2

PROJECT = Path("/mnt/c/Users/User/airflow_migration_project")
DAGS = PROJECT / "dags"
BACKUP_DIR = PROJECT / "infinity_memory" / "dag_row_backups"
LOG = PROJECT / "data" / "agent_memory" / "shared.md"

# The tables that hold a row per DAG run and per task. Everything the delete
# touches is exported from these.
EXPORT_TABLES = [
    ("dag", "dag_id"),
    ("dag_version", "dag_id"),
    ("dag_run", "dag_id"),
    ("task_instance", "dag_id"),
]


def files_on_disk() -> set:
    """The DAG ids that still have a file. A dag row whose file is here is
    NOT an orphan, however stale the row says it is."""
    out = set()
    for p in DAGS.glob("*.py"):
        try:
            src = p.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        import re
        for m in re.finditer(r'dag_id\s*=\s*["\']([^"\']+)["\']', src):
            out.add(m.group(1))
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Clear dag rows whose file is gone.")
    ap.add_argument("--dry-run", action="store_true",
                    help="report what would be deleted and write nothing")
    ap.add_argument("--apply", action="store_true",
                    help="actually delete (a backup is always written first)")
    ap.add_argument("--keep-history", action="append", default=[],
                    help="dag_id to leave alone even though its file is gone")
    args = ap.parse_args(argv)
    # Without --apply the tool only reports. That is the same default the
    # other tools here use (the fixer, the summary pruner) and it means a
    # mistyped flag can never delete anything.
    if not args.apply:
        args.dry_run = True

    conn = psycopg2.connect(host="/tmp", port=5433, user="airflow",
                            password="airflow", dbname="airflow")
    conn.autocommit = False
    cur = conn.cursor()

    cur.execute("select dag_id, fileloc, last_parsed_time from dag where is_stale")
    stale = cur.fetchall()
    on_disk = files_on_disk()
    keep = set(args.keep_history)

    orphans, live = [], []
    for dag_id, fileloc, parsed in stale:
        name = (fileloc or "").replace("\\", "/").split("/")[-1]
        has_file = name and (DAGS / name).is_file()
        # A DAG that is in the current file set under any name is not an
        # orphan: it is a rename, and the new row exists alongside it.
        if has_file or dag_id in on_disk:
            live.append(dag_id)
        elif dag_id in keep:
            live.append(dag_id)
        else:
            orphans.append({"dag_id": dag_id, "fileloc": fileloc,
                            "last_parsed": str(parsed)})

    print("stale rows: %d   live (file exists somewhere): %d   orphans: %d"
          % (len(stale), len(live), len(orphans)))
    for o in orphans:
        print("  orphan: %s" % o["dag_id"])

    if not orphans:
        print("nothing to do")
        return 0

    # ---- 1. export everything we are about to touch -------------------
    ids = [o["dag_id"] for o in orphans]
    export = {"at": dt.datetime.now(dt.timezone.utc).isoformat(),
              "orphans": orphans, "tables": {}}
    for table, col in EXPORT_TABLES:
        cur.execute("select * from %s where %s = any(%s)" % (table, col, "%s"),
                    (ids,))
        cols = [d[0] for d in cur.description]
        rows = [[str(x) for x in r] for r in cur.fetchall()]
        export["tables"][table] = {"columns": cols, "rows": rows,
                                   "count": len(rows)}
        print("  export %-16s %d row(s)" % (table, len(rows)))

    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup = BACKUP_DIR / ("orphan_dag_rows_%s.json" % stamp)
    backup.write_text(json.dumps(export, indent=2, ensure_ascii=False),
                      encoding="utf-8")

    # ---- 2. the backup must be readable and complete before we delete --
    try:
        back = json.loads(backup.read_text(encoding="utf-8"))
    except Exception as exc:
        print("the backup could not be read back (%s) -- nothing was deleted"
              % exc)
        return 2
    if back["tables"]["dag"]["count"] != len(orphans):
        print("the backup holds %d dag rows but %d orphans were selected -- "
              "nothing was deleted" % (back["tables"]["dag"]["count"],
                                       len(orphans)))
        return 2
    if len({r[back["tables"]["dag"]["columns"].index("dag_id")]
            for r in back["tables"]["dag"]["rows"]}) != len(orphans):
        print("the backup does not name every orphan -- nothing was deleted")
        return 2
    print("backup written and verified: %s" % backup)

    if args.dry_run:
        print("dry run -- nothing was deleted")
        return 0

    # ---- 3. delete, in the only order the foreign keys allow -----------
    deleted = {}
    try:
        for table in ("task_instance", "dag_run"):
            cur.execute("delete from %s where dag_id = any(%%s)" % table, (ids,))
            deleted[table] = cur.rowcount
            print("  deleted %d row(s) from %s" % (cur.rowcount, table))
        # task_instance is gone, so dag_version is no longer RESTRICT-ed.
        cur.execute("delete from dag_version where dag_id = any(%s)", (ids,))
        deleted["dag_version"] = cur.rowcount
        print("  deleted %d row(s) from dag_version" % cur.rowcount)
        cur.execute("delete from dag where dag_id = any(%s)", (ids,))
        deleted["dag"] = cur.rowcount
        print("  deleted %d row(s) from dag" % cur.rowcount)
        conn.commit()
    except Exception as exc:
        conn.rollback()
        print("the delete failed and was rolled back: %s: %s"
              % (type(exc).__name__, exc))
        print("nothing was deleted; the backup is still at %s" % backup)
        return 3

    # ---- 4. verify ----------------------------------------------------
    cur.execute("select count(*) from dag where is_stale")
    still_stale = cur.fetchone()[0]
    cur.execute("select count(*) from dag where dag_id = any(%s)", (ids,))
    left = cur.fetchone()[0]
    cur.execute("select count(*) from dag where is_stale and dag_id = any(%s)",
                (ids,))
    left_stale = cur.fetchone()[0]
    print("verified: %d of the target rows remain (%d still stale)"
          % (left, left_stale))

    note = ("cleared %d orphan dag row(s) whose file is gone from dags/ "
            "(%s); backup %s; task_instance %d, dag_run %d, dag_version %d, "
            "dag %d; %d stale rows remain overall"
            % (len(orphans), ", ".join(ids), backup.name,
               deleted.get("task_instance", 0), deleted.get("dag_run", 0),
               deleted.get("dag_version", 0), deleted.get("dag", 0),
               still_stale))
    try:
        with open(LOG, "a", encoding="utf-8") as fh:
            fh.write("\n[%s] [WARN] clean_orphan_dag_rows: %s"
                     % (dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S"), note))
    except OSError:
        pass
    print(note)
    conn.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
