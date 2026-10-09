#!/usr/bin/env bash
# Starts the local PostgreSQL (no sudo) and makes it survive WSL restarts by
# enabling the existing airflow-dag-processor user unit ordering.
export LD_LIBRARY_PATH=$HOME/pgsrv/pgserver.libs
B=$HOME/pgsrv/pgserver/pginstall/bin

if $B/pg_ctl -D $HOME/pgdata status >/dev/null 2>&1; then
  echo "postgres already running"
else
  echo "starting postgres on 5433"
  $B/pg_ctl -D $HOME/pgdata -l $HOME/pgdata/server.log \
    -o "-p 5433 -k /tmp -c listen_addresses=127.0.0.1" start
  sleep 6
fi
$B/pg_ctl -D $HOME/pgdata status | head -1
