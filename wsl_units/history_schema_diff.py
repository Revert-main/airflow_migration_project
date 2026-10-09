#!/usr/bin/env python3
"""Print the column layout of the SQLite history vs the live PostgreSQL metadata DB
for the tables we intend to restore (dag_run, task_instance). Read-only."""
import os
import sqlite3
import sys

import psycopg2

SQLITE = os.path.expanduser("~/airflow/airflow.db")
PG = dict(host="/tmp", port=5433, user="airflow", dbname="airflow")
TABLES = ("dag_run", "task_instance")


def sqlite_cols(cur, table):
    cur.execute(f"PRAGMA table_info({table})")
    return [(r[1], r[2], bool(r[3])) for r in cur.fetchall()]


def pg_cols(cur, table):
    cur.execute(
        """
        SELECT column_name, data_type, is_nullable, column_default
        FROM information_schema.columns
        WHERE table_name = %s
        ORDER BY ordinal_position
        """,
        (table,),
    )
    out = []
    for name, dtype, nullable, default in cur.fetchall():
        out.append((name, dtype, nullable == "YES", default))
    return out


def main():
    sq = sqlite3.connect(f"file:{SQLITE}?mode=ro", uri=True)
    s_cur = sq.cursor()
    pg = psycopg2.connect(**PG)
    p_cur = pg.cursor()

    for table in TABLES:
        print("=" * 78)
        print(f"TABLE {table}")
        print("=" * 78)
        try:
            s = sqlite_cols(s_cur, table)
        except sqlite3.OperationalError as exc:
            print(f"  sqlite: {exc}")
            s = []
        p = pg_cols(p_cur, table)
        s_names = {c[0] for c in s}
        p_names = {c[0] for c in p}

        print("\n-- in BOTH --")
        for name, dtype, nullable, *rest in p:
            if name in s_names:
                sdtype = next(c[1] for c in s if c[0] == name)
                print(f"  {name:<28} sqlite={sdtype:<16} pg={dtype:<26} null={nullable}")

        print("\n-- ONLY in sqlite (will be dropped) --")
        for c in s:
            if c[0] not in p_names:
                print(f"  {c[0]:<28} {c[1]}")

        print("\n-- ONLY in postgres (will be defaulted/NULL) --")
        for name, dtype, nullable, default in p:
            if name not in s_names:
                print(f"  {name:<28} {dtype:<26} null={nullable} default={default}")

        print("\n-- non-nullable in postgres with no default --")
        for name, dtype, nullable, default in p:
            if not nullable and default is None:
                mark = "OK (from sqlite)" if name in s_names else "*** PROBLEM: no source ***"
                print(f"  {name:<28} {mark}")

    print("\n-- max ids in sqlite --")
    for table, col in (("dag_run", "id"), ("task_instance", "id")):
        try:
            print(f"  {table}.{col} max = {s_cur.execute(f'select max({col}) from {table}').fetchone()[0]}")
        except Exception as exc:
            print(f"  {table}: {exc}")
    print("-- max ids in postgres --")
    for table, col in (("dag_run", "id"), ("task_instance", "id")):
        p_cur.execute(f"select max({col}), count(*) from {table}")
        print(f"  {table}.{col} max = {p_cur.fetchone()}")

    print("\n-- sample sqlite dag_run --")
    s_cur.execute("select * from dag_run order by id limit 2")
    names = [d[0] for d in s_cur.description]
    for row in s_cur.fetchall():
        print("   " + str(dict(zip(names, row))))
    print("\n-- sample sqlite task_instance --")
    s_cur.execute("select * from task_instance order by id limit 2")
    names = [d[0] for d in s_cur.description]
    for row in s_cur.fetchall():
        print("   " + str(dict(zip(names, row))))


if __name__ == "__main__":
    sys.exit(main())
