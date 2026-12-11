#!/usr/bin/env bash
# smbshare - authenticated SMB access to THIS-DEKE shares (Mint VM).
# Credentials: ~/.smbcredentials (600). Shares: users (F:\Users), D (D:\).
# Usage:
#   smbshare ls <users|D> [remote-dir]
#   smbshare get <share> <remote-path> <local-path>
#   smbshare put <local-path> <share> <remote-path>
set -euo pipefail
CRED="$HOME/.smbcredentials"
HOST=192.168.1.23
[ -f "$CRED" ] || { echo "missing $CRED" >&2; exit 1; }
cmd="${1:-}"
case "$cmd" in
  ls)
    share="${2:?share required}"; dir="${3:-}"
    if [ -n "$dir" ]; then
      smbclient -A "$CRED" "//$HOST/$share" -c "cd $dir; ls"
    else
      smbclient -A "$CRED" "//$HOST/$share" -c "ls"
    fi
    ;;
  get)
    smbclient -A "$CRED" "//$HOST/$2" -c "get $3 $4"
    ;;
  put)
    smbclient -A "$CRED" "//$HOST/$3" -c "put $2 $4"
    ;;
  *)
    echo "usage: smbshare ls <users|D> [remote-dir] | get <share> <remote> <local> | put <local> <share> <remote>" >&2
    exit 2
    ;;
esac
