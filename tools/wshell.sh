#!/bin/bash
# wshell.sh — restart-safe shell runner for this box.
#
# Why this exists (measured 2026-11-25):
#   - recursive grep over /mnt/f (Windows FS via drvfs) takes >90s and gets
#     moved to the background by the tool; rg does the same search in <2s.
#   - the opencode server restarts under load and SIGTERMs its children, so
#     anything still running in the foreground loses its result. `run`
#     detaches with setsid and writes stdout/stderr/rc to a checkpoint file;
#     `wait` reads it back in a sub-second command after any restart.
#
# Usage:
#   wshell.sh search <pattern> [dir] [glob ...]   fast rg, checkpointed
#   wshell.sh run <tag> <seconds> <cmd> [args...] detached, restart-safe
#   wshell.sh wait <tag>                         print result (DONE/RUNNING)
#   wshell.sh list                               all checkpoints
#   wshell.sh recover <shell-id-fragment>        read output of a cancelled tool call
#   wshell.sh status                             load, memory, top processes
#   wshell.sh _child <secs> <dir> <cmd> [args]   internal, do not call
set -u

ROOT=/tmp/opencode/wshell
mkdir -p "$ROOT"
MODE=${1:-status}

case "$MODE" in
  _child)
    secs=$2; d=$3; shift 3
    timeout "${secs}s" "$@" >"$d.out" 2>"$d.err"
    rc=$?
    printf '%s\n' "$rc" >"$d.rc.tmp"
    mv -f "$d.rc.tmp" "$d.rc"          # atomic: wait never sees a half rc
    exit 0
    ;;

  run)
    tag=$2; secs=${3:-120}; shift 3
    case "$tag" in *[!A-Za-z0-9_.-]*|'') echo "bad tag" >&2; exit 2 ;; esac
    d="$ROOT/$tag"
    rm -f "$d.out" "$d.err" "$d.rc" "$d.rc.tmp" "$d.pid"
    setsid nohup "$0" _child "$secs" "$d" "$@" </dev/null >/dev/null 2>&1 &
    echo $! >"$d.pid"
    echo "started $tag pid=$(cat "$d.pid") checkpoint=$d"
    ;;

  wait)
    tag=$2
    case "$tag" in *[!A-Za-z0-9_.-]*|'') echo "bad tag" >&2; exit 2 ;; esac
    d="$ROOT/$tag"
    if [ -f "$d.rc" ]; then
      echo "DONE $(basename "$d") rc=$(cat "$d.rc")"
      [ -s "$d.out" ] && cat "$d.out"
      [ -s "$d.err" ] && { echo '--- stderr ---' >&2; cat "$d.err" >&2; }
    else
      echo "RUNNING $(basename "$d") pid=$(cat "$d.pid" 2>/dev/null || echo '?')"
      [ -s "$d.out" ] && tail -8 "$d.out"
    fi
    ;;

  search)
    pat=$2; dir=${3:-/mnt/c/Users/User/airflow_migration_project}; shift 2 || shift $#
    args=(-n --no-heading -m 200 -g '!node_modules' -g '!.git' -g '!*.log')
    for g in "$@"; do args+=(-g "$g"); done
    timeout 20s rg "${args[@]}" -- "$pat" "$dir" 2>&1 | tee "$ROOT/search.last"
    rc=${PIPESTATUS[0]}
    echo "[search rc=$rc; checkpoint=$ROOT/search.last]" >&2
    exit 0
    ;;

  list)
    for f in "$ROOT"/*.rc; do
      [ -e "$f" ] || continue
      b=${f%.rc}
      echo "$(basename "$b") rc=$(cat "$f") out=$(wc -c <"$b.out") bytes"
    done
    ;;

  recover)
    # The tool streams every shell call to
    # ~/.local/share/opencode/shell/<hash>/sh_<id>.out. A cancelled call keeps
    # that file even though its tool result is gone -- so read it back instead
    # of re-running a slow command.
    frag=${2:-}
    [ -n "$frag" ] || { echo "usage: wshell.sh recover <id-fragment>" >&2; exit 2; }
    found=0
    for f in /home/this-project/.local/share/opencode/shell/*/sh_*"$frag"*.out; do
      [ -f "$f" ] || continue
      found=1
      echo "=== $f ($(wc -c <"$f") bytes) ==="
      cat "$f"
    done
    [ "$found" = 1 ] || echo "no output file for '$frag'"
    ;;

  status)
    uptime
    free -h | head -2
    ;;

  *)
    echo "usage: wshell.sh {search|run|wait|list|status} ..." >&2
    exit 2
    ;;
esac
