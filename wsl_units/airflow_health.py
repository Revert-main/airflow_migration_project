#!/usr/bin/env python3
"""Airflow health: config sanity + why assets/datasets are empty. Read-only."""
import psycopg2

pg = psycopg2.connect(host="/tmp", port=5433, user="airflow", dbname="airflow")
pg.autocommit = True
cur = pg.cursor()


def q(sql, label=None):
    try:
        cur.execute(sql)
        return cur.fetchall()
    except Exception as exc:
        print(f"  !! {label or sql[:60]}: {exc}")
        return []


print("=" * 72)
print("asset-ish table counts")
print("=" * 72)
for t in ("asset", "asset_event", "asset_alias", "asset_dag_run_queue", "asset_active"):
    rows = q("select count(*) from " + t, t)
    if rows:
        print(f"  {t:<24} {rows[0][0]}")

print()
print("=" * 72)
print("dag table state")
print("=" * 72)
cols = [r[0] for r in q("select column_name from information_schema.columns where table_name='dag'")]
print("  columns:", ", ".join(cols))
for row in q("select dag_id, is_paused, last_parsed_time from dag order by dag_id"):
    print(f"  {row[0]:<34} paused={row[1]!s:<6} parsed={row[2]}")

print()
print("=" * 72)
print("timetable / schedule per dag")
print("=" * 72)
for row in q("select dag_id, timetable_summary from dag order by dag_id"):
    print(f"  {row[0]:<34} {row[1]}")

print()
print("=" * 72)
print("asset-like variables")
print("=" * 72)
for row in q("select key, value from variable order by key"):
    v = (row[1] or "")[:100].replace("\n", " ")
    print(f"  {row[0]:<34} {v}")

print()
print("=" * 72)
print("plugin / provider summary")
print("=" * 72)
for row in q("select package, version from provider order by 1"):
    print("  ", row)
