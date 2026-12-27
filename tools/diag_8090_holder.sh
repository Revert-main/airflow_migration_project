#!/bin/bash
# Who holds 0.0.0.0:8090 inside WSL when ss shows nothing?
set -u
echo "== /proc/net/tcp entries for :8090 (hex 1F9A) =="
awk '$2 ~ /:1F9A$/ || $3 ~ /:1F9A$/ {print}' /proc/net/tcp /proc/net/tcp6 2>/dev/null || echo none
echo "== full ss (any state) matching 8090 =="
ss -antp 2>/dev/null | grep 8090 || echo none
echo "== every socket inode in /proc/*/fd pointing at 8090 holders =="
for fd in /proc/[0-9]*/fd/*; do
    tgt=$(readlink "$fd" 2>/dev/null) || continue
    case "$tgt" in socket:*) echo "$fd -> $tgt";; esac
done > /tmp/sockfds.txt 2>/dev/null
# match inodes from /proc/net/tcp against fd list
inodes=$(awk '$2 ~ /:1F9A$/ {print $10}' /proc/net/tcp /proc/net/tcp6 2>/dev/null)
if [ -n "$inodes" ]; then
    for ino in $inodes; do
        grep -l "socket:\[$ino\]" /proc/[0-9]*/fd/* 2>/dev/null | head -3 | while read -r f; do
            pid=$(echo "$f" | cut -d/ -f3)
            echo "inode $ino held by pid $pid: $(tr '\0' ' ' < /proc/$pid/cmdline 2>/dev/null | cut -c1-140)"
        done
    done
else
    echo "no tcp inode on 8090"
fi
echo "== competing units =="
systemctl --user list-units --no-pager 2>/dev/null | grep -iE 'code|vscode' || echo "  none (user)"
systemctl list-units --no-pager 2>/dev/null | grep -iE 'code-server|vscode' || echo "  none (system)"
echo "== current unit status =="
systemctl --user status code-server.service --no-pager 2>&1 | head -6
