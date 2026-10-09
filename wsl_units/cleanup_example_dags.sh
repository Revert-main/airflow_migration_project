#!/usr/bin/env bash
# Removes Airflow's bundled example DAGs (stale serialized_dag rows that break
# `airflow dags list`). Only touches DAGs whose file lived in the venv's
# example_dags folder. Project DAGs under /mnt/c are never touched.
set -uo pipefail

DB="/home/this-project/airflow/airflow.db"
BAK="/home/this-project/airflow/airflow.db.bak-$(date +%Y%m%d-%H%M%S)"

echo "==> backing up -> $BAK"
python3 - "$DB" "$BAK" <<'PY'
import sqlite3, sys
src, dst = sys.argv[1], sys.argv[2]
s = sqlite3.connect(f"file:{src}?mode=ro", uri=True)
d = sqlite3.connect(dst)
s.backup(d)
d.close(); s.close()
PY
ls -l "$BAK"

echo "==> listing example dag_ids to remove"
mapfile -t IDS < <(python3 - "$DB" <<'PY'
import sqlite3, sys
c = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
for (d,) in c.execute("select dag_id from dag where fileloc like '%/example_dags/%'"):
    print(d)
PY
)
echo "count: ${#IDS[@]}"

echo "==> deleting via Airflow API (proper cascade)"
ok=0; fail=0
for id in "${IDS[@]}"; do
  code=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE \
    "http://127.0.0.1:8091/api/v2/dags/$(printf '%s' "$id" | sed 's/ /%20/g')")
  if [ "$code" = "200" ] || [ "$code" = "204" ]; then
    ok=$((ok+1))
  else
    fail=$((fail+1)); echo "  FAILED $id -> HTTP $code"
  fi
done
echo "deleted=$ok failed=$fail"

echo "==> remaining"
python3 - "$DB" <<'PY'
import sqlite3, sys
c = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
for t in ("dag", "serialized_dag", "dag_run", "task_instance"):
    print(f"  {t:16}", c.execute(f"select count(*) from {t}").fetchone()[0])
PY
