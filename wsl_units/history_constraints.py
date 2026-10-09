#!/usr/bin/env python3
"""Inspect foreign keys + identity sequences on the live metadata DB before restoring."""
import psycopg2

PG = dict(host="/tmp", port=5433, user="airflow", dbname="airflow")

QUERIES = [
    (
        "foreign keys",
        """
        SELECT tc.table_name, kcu.column_name, ccu.table_name AS ref_table, ccu.column_name AS ref_col
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
        JOIN information_schema.constraint_column_usage ccu
          ON ccu.constraint_name = tc.constraint_name AND tc.constraint_name = ccu.constraint_name
        WHERE tc.constraint_type = 'FOREIGN KEY'
          AND tc.table_name IN ('dag_run','task_instance')
        ORDER BY 1,2
        """,
    ),
    (
        "unique constraints",
        """
        SELECT tc.table_name, string_agg(kcu.column_name, ',' ORDER BY kcu.ordinal_position) AS cols,
               tc.constraint_type
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
        WHERE tc.table_name IN ('dag_run','task_instance')
          AND tc.constraint_type IN ('UNIQUE','PRIMARY KEY')
        GROUP BY 1,3
        ORDER BY 1,2
        """,
    ),
    (
        "identity/sequence",
        """
        SELECT table_name, column_name, is_identity, identity_generation, column_default
        FROM information_schema.columns
        WHERE table_name IN ('dag_run','task_instance') AND (is_identity = 'YES' OR column_default IS NOT NULL)
        ORDER BY 1,2
        """,
    ),
]


def main():
    with psycopg2.connect(**PG) as pg, pg.cursor() as cur:
        for title, sql in QUERIES:
            print("=" * 78)
            print(title)
            print("=" * 78)
            cur.execute(sql)
            for row in cur.fetchall():
                print("  " + str(row))
        print("=" * 78)
        print("current rows / existing runs")
        print("=" * 78)
        cur.execute("select dag_id, run_id, id from dag_run order by id")
        for row in cur.fetchall():
            print("  " + str(row))
        cur.execute("select count(*), count(distinct id) from task_instance")
        print("  task_instance count/distinct id =", cur.fetchone())


if __name__ == "__main__":
    main()
