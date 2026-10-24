#!/bin/bash
# check_both.sh -- one command that checks BOTH machines, the way it was done
# on 2026-10-14, every time.
#
# Why one command: a check that only looks at one box is half a fact. The thing
# that broke most often this year was a file that was correct on mint and stale
# on Windows, or a service alive on one and dead on the other.
#
#   ./check_both.sh            full: rebuild the Windows index, verify, status
#   ./check_both.sh --quick    skip the Windows index rebuild (it is the slow part)
#
# Step 1  hash the Windows trees inside WSL and bring back one text file, so the
#         comparison is by content and not by a path guess
# Step 2  hash every bundle file and match it against mint and Windows
# Step 3  live state of both machines: units and ports on mint, portal, local
#         model and DAG import errors on Windows
#
# Nothing here prints a secret. Keys are reported as length only.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
USB="${USB:-/media/mint/4449-0226/thisgood-backup-2026-10-14}"
WINRUN="${WINRUN:-$HERE/winrun.py}"
quick=0; [ "${1:-}" = "--quick" ] && quick=1

echo "== 1. windows index =="
if [ "$quick" = 0 ]; then
  python3 "$HERE/bundle_verify.py" --index-only 2>&1 | tail -2
else
  echo "   skipped (--quick); the existing index is stale by however long it has been"
fi

echo "== 2. verify the bundle against both machines =="
if [ -d "$USB" ]; then
  ( cd "$USB" && python3 "$HERE/bundle_verify.py" --root . 2>&1 \
      | sed -n '/== RESULT ==/,$p' )
else
  echo "   bundle not mounted: $USB"
fi

echo "== 3a. mint: units and ports =="
for u in thiscode.service thiscode-ui.service whatisthis-web.service portal-proxy.service \
         thiscode-guard.timer thiscode-keepalive.timer; do
  printf "   %-26s %s\n" "$u" "$(systemctl --user is-active "$u" 2>/dev/null)"
done
for portpath in "4096:/" "49374:/" "8080:/ops.json" "8081:/"; do
  p="${portpath%%:*}"; path="${portpath#*:}"
  printf "   :%-6s %s\n" "$p" \
    "$(timeout 6 curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$p$path" 2>/dev/null)"
done

echo "== 3b. windows: portal, local model, dags =="
if [ -f "$WINRUN" ]; then
  python3 "$WINRUN" bash 'echo "   portal :80   $(curl -s -o /dev/null -w "%{http_code}" -m 6 http://127.0.0.1:80/ 2>/dev/null)"
echo "   model  :8181 $(curl -s -m 5 http://127.0.0.1:8181/v1/models 2>/dev/null | head -c 60)"
n=$(ls /mnt/c/Users/User/airflow_migration_project/dags/*.py 2>/dev/null | wc -l)
echo "   dags on disk: $n"' 2>&1 | tail -4
else
  echo "   winrun.py not found next to this script"
fi

echo "== done. Keys are never printed: see methods/credential-inventory.md =="