#!/usr/bin/env python3
"""probe_times.py -- measure the probes the guard times, then feed the calculator.

Why this exists: a timeout is a claim about how long work may take. The guard's
timeouts came from ms_budget_calc.py, which needs samples, and the samples used
to be typed by hand from whatever run happened to be going on. This measures
them instead: five samples per probe, the failed ones recorded as null so the
calculator ignores them rather than silently treating a timeout as a fast answer.

    python3 probe_times.py --base http://127.0.0.1:8080 --out samples.json
    python3 probe_times.py --base http://192.168.108.128:8080 --out s2.json
    ../calc budgets-file samples.json time_budgets.json

Probe names are the ones in ms_budget_calc.WEIGHTS, so the output drops straight
into the calculator. front_door_report is the full localhtml run of 25 requests
and is left null here on purpose: it is a script, not a page, and measuring a
page is not the same claim.
"""
import argparse
import json
import time
import urllib.error
import urllib.request

# name -> (kind, target). "page" means a URL on the mint front door; "airflow"
# means the Airflow api-server, which only exists on the machine that runs it.
PAGES = {
    "mint_ops": "/ops.json",
    "mint_front_report": "/airflow.json",
    "mint_ubuntu": "/ubuntu.json",
    "mint_topology": "/topology.json",
    "portal_health": "/w",
}
AIRFLOW = "http://127.0.0.1:8091/api/v2/dags?limit=1&only_active=false"


def timed(url, timeout):
    t0 = time.monotonic()
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            r.read()
        return round((time.monotonic() - t0) * 1000.0, 1), None
    except (urllib.error.URLError, OSError, ValueError) as e:
        return None, str(e)[:80]


def main():
    ap = argparse.ArgumentParser(description="measure the guard's probes")
    ap.add_argument("--base", default="http://127.0.0.1:8080",
                    help="mint front door, as the caller sees it")
    ap.add_argument("--airflow", default=None,
                    help="Airflow api-server URL; skipped when not given")
    ap.add_argument("--rounds", type=int, default=5)
    ap.add_argument("--out", default="samples.json")
    a = ap.parse_args()

    samples, errors = {}, {}
    targets = [(n, a.base.rstrip("/") + p) for n, p in PAGES.items()]
    if a.airflow:
        targets.insert(0, ("airflow_api_dags", a.airflow))
    for name, url in targets:
        row = []
        for _ in range(a.rounds):
            ms, err = timed(url, timeout=60)
            row.append(ms)
            if err:
                errors.setdefault(name, err)
        samples[name] = row
    samples["front_door_report"] = [None] * a.rounds   # a script, not a page

    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(samples, f, indent=2)
    for name in sorted(samples):
        row = [x for x in samples[name] if x]
        print("%-19s n=%d  p50=%s  max=%s" %
              (name, len(row),
               sorted(row)[len(row) // 2] if row else "-",
               max(row) if row else "-"))
    if errors:
        print("failed: %s" % errors)
    print("wrote %s" % a.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

# time: real 2026-12-16T04:04:06.069Z  |  warped 2026-12-16T04:04:30.542Z (+00:00:16.257)  |  5.0x  |  saved 16.257s  |  real 00:00:08.129  |  modelled 00:00:24.386  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
