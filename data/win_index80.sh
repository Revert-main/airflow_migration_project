#!/bin/bash
# One text file describing every project file on this host: sha256, bytes, age
# in days, path. Built here in WSL so the transfer back is kilobytes instead of
# the tree. Read-only: find, stat and sha256sum, nothing is written but the list.
cd /mnt/c/Users/User/airflow_migration_project || exit 1
NOW=$(date +%s)
{
  for t in dags data bin iso_builder chocolate_server; do
    [ -d "$t" ] || continue
    find "$t" -type f ! -path '*/node_modules/*' ! -path '*/.git/*' -size -512M 2>/dev/null |
    while IFS= read -r f; do
      printf '%s  %s  %s  %s\n' \
        "$(sha256sum "$f" | cut -d' ' -f1)" \
        "$(stat -c%s "$f")" \
        "$(( (NOW - $(stat -c%Y "$f")) / 86400 ))" \
        "$f"
    done
  done
} > data/win_index80.txt 2>/dev/null
echo "lines: $(wc -l < data/win_index80.txt)"
head -2 data/win_index80.txt
