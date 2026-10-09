#!/usr/bin/env bash
# Shared helper: write an Airflow cfg key *into the section that actually owns it*.
# Plain `sed`/`append` is what let these values drift into the wrong sections before
# (e.g. dag_dir_list_interval landing under [database] and [kubernetes_executor],
# which Airflow 3.3.1 never reads -> live value silently stayed at the default 60).
set -u

af_set() {
  local cfg="$1" section="$2" key="$3" val="$4"
  local start end cur_sec="" in_target=0 found=0 line

  [ -f "$cfg" ] || { echo "MISSING cfg $cfg"; return 1; }

  # locate the target section span (first occurrence wins)
  start=$(grep -n -m1 "^\[${section}\]\$" "$cfg" | cut -d: -f1)
  if [ -z "$start" ]; then
    printf '\n[%s]\n%s = %s\n' "$section" "$key" "$val" >> "$cfg"
    echo "append [$section] $key = $val"
    return 0
  fi
  end=$(awk -v s="$start" 'NR>s && /^\[/{print NR; exit}' "$cfg")
  [ -z "$end" ] && end=$(( $(wc -l < "$cfg") + 1 ))

  # is the key already inside that span?
  if sed -n "${start},$((end-1))p" "$cfg" | grep -qE "^${key} *="; then
    # escape for the sed replacement: a bare & means "the whole match", which
    # silently corrupted sql_alchemy_conn (...&port=5433 became the old value)
    esc=$(printf '%s' "$val" | sed -e 's/[\\&|]/\\&/g')
    sed -i "${start},$((end-1)) s|^${key} *=.*|${key} = ${esc}|" "$cfg"
    echo "set [$section] $key = $val"
  else
    esc=$(printf '%s' "$val" | sed -e 's/[\\&|]/\\&/g')
    sed -i "${start}a ${key} = ${esc}" "$cfg"
    echo "insert [$section] $key = $val"
  fi
}

# Airflow 3.3.1 key map: what used to live under [scheduler] now lives under [dag_processor].
af_unlimited() {
  local cfg="$1"
  af_set "$cfg" core         parallelism                 10000
  af_set "$cfg" core         max_active_tasks_per_dag    10000
  af_set "$cfg" core         max_active_runs_per_dag     10000
  af_set "$cfg" core         default_pool_task_slot_count -1
  af_set "$cfg" core         load_examples               False
  # NOT 10000: celery.prefork forks this many real OS processes at startup, each
  # ~100-150 MB. This box has ~3.9 GB RAM (RUNBOOK: 16 already OOMed) and the worker
  # unit starts with LimitNOFILESoft=1024 (~400 queues = ~200 fds each). 4 is the
  # value that actually boots; the *scheduling* ceilings above are the unlimited ones.
  af_set "$cfg" celery       worker_concurrency          4
  af_set "$cfg" dag_processor min_file_process_interval  5
  af_set "$cfg" dag_processor refresh_interval           10
  # -1 (unlimited) is a footgun here: one wide query makes the api-server build
  # the whole answer in memory, and it was already sitting at 1 GB RSS inside a
  # 4 GB WSL. 1000 rows is far more than this deployment can show anyway.
  af_set "$cfg" api          max_page_limit              1000

  af_db_pool "$cfg"

  # drop the stale copies so nobody reads the wrong section again
  sed -i '/^dag_dir_list_interval *=/d' "$cfg"

  echo "--- unlimited set ---"
  awk '/^\[/{s=$0} /^(parallelism|max_active_tasks_per_dag|max_active_runs_per_dag|default_pool_task_slot_count|load_examples|worker_concurrency|min_file_process_interval|refresh_interval|max_page_limit|sql_alchemy_pool_size|sql_alchemy_max_overflow|pool_recycle|pool_pre_ping) *=/{print s"  ->  "$0}' "$cfg"
}

# Not a limit, but it belongs to the same single source of truth. Two related
# problems, one cause: the WSL loopback drops TCP connections, and on this box
# 13 of 20 plain TCP connects to Postgres:5433 fail while 10 of 10 connects over
# the Unix socket succeed. Airflow was reaching the metadata DB through that same
# flaky path, which is what produced the api-server's 500
# "_handle_dbapi_exception_noconnection" — it looked like a flaky relay because
# it partly was one.
#   * sql_alchemy_conn -> Unix socket, which the relay cannot touch
#   * small pools + pre_ping, so 5 services cannot fight over max_connections=100
af_db_pool() {
  local cfg="$1"
  af_set "$cfg" database     sql_alchemy_conn            "postgresql+psycopg2://airflow:airflow@/airflow?host=/tmp&port=5433"
  af_set "$cfg" database     sql_alchemy_pool_size        5
  af_set "$cfg" database     sql_alchemy_max_overflow     5
  af_set "$cfg" database     pool_recycle                 1800
  af_set "$cfg" database     pool_pre_ping                True
}
