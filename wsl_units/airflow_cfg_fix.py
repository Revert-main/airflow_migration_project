#!/usr/bin/env python3
"""Fix the live Airflow config in place: point plugins_folder at the folder that
actually exists. Idempotent, takes its own backup, prints a diff."""
import difflib
import os
import re
import shutil
import subprocess
import time

CFG = os.path.expanduser("~/airflow/airflow.cfg")
REAL_PLUGINS = "/mnt/c/Users/User/airflow_migration_project/plugins"


def read():
    with open(CFG, encoding="utf-8") as fh:
        return fh.read()


def set_option(text, section, key, value):
    """Rewrite `key = ...` inside [section] only; append the key if absent."""
    lines = text.splitlines(keepends=True)
    pat = re.compile(rf"^(\s*){re.escape(key)}(\s*=\s*)(.*)$")
    out, in_section, done = [], False, False
    for line in lines:
        m = re.match(r"^\s*\[([^\]]+)\]\s*$", line)
        if m:
            if in_section and not done:
                out.append(f"{key} = {value}\n")
                done = True
            in_section = m.group(1) == section
        elif in_section:
            pm = pat.match(line.rstrip("\n"))
            if pm:
                out.append(f"{key} = {value}\n")
                done = True
                continue
        out.append(line)
    if not done:
        if in_section:
            out.append(f"{key} = {value}\n")
        else:
            raise SystemExit(f"section [{section}] not found in {CFG}")
    return "".join(out)


def main():
    before = read()
    after = before

    problems = []

    # 1. plugins_folder points at a directory that does not exist. The two systemd
    #    units mask this with AIRFLOW__CORE__PLUGINS_FOLDER, so only ad-hoc
    #    `airflow ...` invocations were silently loading zero plugins.
    if not os.path.isdir(REAL_PLUGINS):
        raise SystemExit(f"{REAL_PLUGINS} does not exist -- refusing to point config at it")
    m = re.search(r"^plugins_folder\s*=\s*(.*)$", before, re.M)
    current = m.group(1).strip() if m else None
    if current != REAL_PLUGINS:
        problems.append(f"plugins_folder {current!r} -> {REAL_PLUGINS!r} (did not exist on disk)")
        after = set_option(after, "core", "plugins_folder", REAL_PLUGINS)

    # 2. dags_folder in the file is right, but confirm.
    m = re.search(r"^dags_folder\s*=\s*(.*)$", after, re.M)
    dags = m.group(1).strip() if m else None
    if not dags or not os.path.isdir(dags):
        problems.append(f"dags_folder {dags!r} does not exist on disk")
    else:
        print(f"dags_folder ok: {dags}")

    if after == before:
        print("config already correct -- nothing to change")
    else:
        backup = f"{CFG}.bak-{time.strftime('%Y%m%d-%H%M%S')}-cfgfix"
        shutil.copy2(CFG, backup)
        with open(CFG, "w", encoding="utf-8") as fh:
            fh.write(after)
        print(f"backup: {backup}")
        diff = list(difflib.unified_diff(before.splitlines(), after.splitlines(),
                                         "airflow.cfg", "airflow.cfg", lineterm="", n=1))
        print("\n".join(diff))

    print()
    print("changes applied:")
    for p in problems:
        print(f"  - {p}")
    if not problems:
        print("  (none)")


if __name__ == "__main__":
    main()
