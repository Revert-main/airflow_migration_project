#!/usr/bin/env bash
# ============================================================================
#  share_port80_to_ubuntu.sh - make Windows' port 80 reachable as localhost:80 from here.
#
#  Why this exists. Chocolate (C:\Users\User\airflow_migration_project\chocolate_server)
#  binds 0.0.0.0:80 on the Windows side, so it IS reachable from WSL -- just not by
#  the name "localhost". networkingMode=VirtioProxy in F:\Users\User\.wslconfig gives
#  WSL its own loopback, so localhost here means Ubuntu, never Windows.
#
#  Two stages, in this order, because they fail differently:
#    1. prove the portal answers at the host IP. If this fails, the problem is not
#       the loopback, it is chocolate being down or the host firewall eating the
#       inbound -- socat would just forward into nothing.
#    2. bind 127.0.0.1:80 here and forward. Only now is socat worth starting.
#
#  The host IP is read from /etc/resolv.conf's nameserver. Under VirtioProxy that
#  is the Windows host as seen from this VM. It CHANGES every time WSL restarts,
#  which is why this resolves it at run time instead of hardcoding it, and why
#  "it worked yesterday" is not evidence of anything.
#
#  Usage:
#     ./share_port80_to_ubuntu.sh            check, then forward if needed
#     ./share_port80_to_ubuntu.sh -Check     only print what would happen
#     ./share_port80_to_ubuntu.sh -Stop      kill the forward, if running
# ============================================================================
set -uo pipefail

PORT=80
PROBE_PATH='/tools/health'
LOCK=/tmp/sara_port80_share.lock
LOG=/tmp/sara_port80_share.log

MODE=run
case "${1:-}" in
  -Check) MODE=check ;;
  -Stop)  MODE=stop  ;;
  -h|--help)
    sed -n '2,26p' "$0" | sed 's/^# \{0,1\}//'
    exit 0 ;;
  '') ;;
  *) echo "unknown option: $1 (try -h)" >&2; exit 2 ;;
esac

say() { printf '%s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------------------
# The host IP. /etc/resolv.conf nameserver is the documented way to reach the
# Windows host from a VirtioProxy VM. Trim any trailing junk so a stray CR or
# comment cannot silently produce an unroutable address.
# ---------------------------------------------------------------------------
host_ip() {
  awk '/^nameserver/ { print $2; exit }' /etc/resolv.conf 2>/dev/null | tr -d '\r' | head -1
}

# ---------------------------------------------------------------------------
# Is something already forwarding on the loopback port?
# ---------------------------------------------------------------------------
forwarding_pid() {
  pgrep -f "socat .*TCP-LISTEN:${PORT}" 2>/dev/null | head -1
}

# ---------------------------------------------------------------------------
# health_probe HOST -- true only on HTTP 200. A refused connection and a 502 both
# fail, deliberately: 502 means something answered but could not reach chocolate,
# which socat cannot fix.
# ---------------------------------------------------------------------------
health_probe() {
  local ip="$1" code
  code=$(curl -s -o /dev/null -w '%{http_code}' --connect-timeout 5 --max-time 10 \
         "http://${ip}:${PORT}${PROBE_PATH}" 2>/dev/null) || return 1
  [ "$code" = '200' ]
}

# ---------------------------------------------------------------------------
stop_forward() {
  local pid
  pid=$(forwarding_pid)
  if [ -z "$pid" ]; then
    say "nothing forwarding on localhost:${PORT}"
    return 0
  fi
  kill "$pid" 2>/dev/null
  # Give it a moment; a socat that ignores SIGTERM would otherwise report a
  # failure that is really just "too soon to tell".
  local i
  for i in 1 2 3 4 5 6 7 8 9 10; do
    kill -0 "$pid" 2>/dev/null || { say "stopped forward (pid ${pid})"; return 0; }
    sleep 1
  done
  kill -9 "$pid" 2>/dev/null
  say "killed forward (pid ${pid}) after SIGTERM was ignored"
}

# ---------------------------------------------------------------------------

ip=$(host_ip)
[ -n "$ip" ] || die "no nameserver in /etc/resolv.conf -- cannot find the Windows host"

say "windows host (from /etc/resolv.conf): ${ip}"
say "portal health path                 : http://${ip}:${PORT}${PROBE_PATH}"

if [ "$MODE" = stop ]; then
  stop_forward
  exit 0
fi

# -- stage 1: does the portal answer at all? ---------------------------------
if health_probe "$ip"; then
  say "stage 1  ok                        : portal answers 200 at ${ip}:${PORT}"
else
  say "stage 1  FAILED                    : nothing answered 200 at ${ip}:${PORT}"
  say ""
  say "Fix this on Windows before forwarding -- a forward into a dead portal just"
  say "turns a clear 'connection refused' into a misleading hang:"
  say "    cd C:\\Users\\User\\airflow_migration_project"
  say "    .\\start_all.ps1 -Status"
  say ""
  say "If chocolate is up but this still fails, the Windows firewall is dropping"
  say "inbound on the vEthernet (WSL) interface. Chocolate binds 0.0.0.0, so the"
  say "listener is not the problem; the packet is."
  exit 1
fi

# -- stage 2: forward loopback:80 -> host:80 ---------------------------------
existing=$(forwarding_pid)
if [ -n "$existing" ]; then
  say "stage 2  already forwarding        : pid ${existing}"
  say ""
  say "localhost:${PORT} should now work here."
  exit 0
fi

if [ "$MODE" = check ]; then
  say "stage 2  would start               : socat TCP-LISTEN:${PORT} -> ${ip}:${PORT}"
  exit 0
fi

command -v socat >/dev/null 2>&1 || die "socat is not installed -- sudo apt-get install -y socat"

if [ "$(id -u)" != '0' ]; then
  die "binding a port needs root -- run: sudo $0"
fi

# flock so two shells racing to fix this cannot leave one forward orphaned.
exec 9>"$LOCK" || die "cannot open lock ${LOCK}"
flock -n 9 || die "another share_port80 is already working on this host"

say "starting forward -> ${ip}:${PORT}"
socat TCP-LISTEN:${PORT},fork,reuseaddr,bind=127.0.0.1 \
      TCP:${ip}:${PORT} >>"$LOG" 2>&1 &
new_pid=$!

sleep 2
kill -0 "$new_pid" 2>/dev/null || die "socat died on startup -- see ${LOG}"

# Confirm through the loopback, not just the upstream. A forward that binds but
# does not carry traffic is the exact failure this whole script exists to catch,
# so "it started" is not good enough here.
if curl -s -o /dev/null --connect-timeout 5 --max-time 10 \
     "http://127.0.0.1:${PORT}${PROBE_PATH}"; then
  say "stage 2  ok                        : localhost:${PORT} answering (pid ${new_pid})"
  say ""
  say "It runs in the background and dies when this shell exits. To keep it:"
  say "    sudo nohup socat TCP-LISTEN:${PORT},fork,reuseaddr,bind=127.0.0.1 \\"
  say "        TCP:${ip}:${PORT} >/dev/null 2>&1 &"
  say ""
  say "Stop it with:  ./share_port80_to_ubuntu.sh -Stop"
else
  kill "$new_pid" 2>/dev/null
  die "forward bound but localhost:${PORT} did not answer -- see ${LOG}"
fi