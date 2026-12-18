#!/usr/bin/env python3
"""ms_budget_calc - turn measured milliseconds into honest time budgets.

Why (owner, 2026-10-14): the guard's timeouts were hand-picked numbers. A
timeout is a workload-weighted claim about how long work may take, so it is
computed, not guessed: budget = max(sample) * weight + FLOOR_MS.

max() not p95 on purpose: five samples is too few to speak of percentiles,
and the cold-start spike IS the number a timeout must survive (topology
measured 5433ms cold vs 2ms warm the same minute).

Usage:
    python3 ms_budget_calc.py samples.json [out_budgets.json]

Input : {"name": [ms, ...], ...}   (null entries = failed probes, ignored)
Output: {"name": {"p50": .., "max": .., "weight": .., "budget_ms": ..}, ...}
"""

import json
import math
import sys

FLOOR_MS = 500          # process start + json parse noise floor
RUNBOOK_WEIGHT = 1.2    # workloads that fan out (portal -> mint -> airflow)

# weight = what this check costs the workload around it. 1.0 = a light
# loopback call; >1 = it fans out or feeds many consumers.
WEIGHTS = {
    "airflow_api_dags": 1.0,
    "portal_health": 1.0,
    "mint_front_report": RUNBOOK_WEIGHT,
    "mint_ops": 1.0,
    "mint_topology": 1.5,   # the heaviest page measured on this box
    "mint_ubuntu": 1.1,
    "front_door_report": 3.0,  # full localhtml run, 25 requests
}


def budget(samples, weight):
    vals = sorted(v for v in samples if v)
    if not vals:
        return None
    p50 = vals[len(vals) // 2]
    mx = vals[-1]
    return {"p50": p50, "max": mx, "weight": weight,
            "budget_ms": int(math.ceil(mx * weight)) + FLOOR_MS}


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 1
    samples = json.load(open(argv[1]))
    out = {}
    for name, vals in samples.items():
        b = budget(vals, WEIGHTS.get(name, 1.0))
        if b is None:
            print("  %-19s ALL PROBES FAILED - budget undefined" % name)
            continue
        out[name] = b
        print("  %-19s p50=%7.1f max=%8.1f x%.1f -> budget %6d ms"
              % (name, b["p50"], b["max"], b["weight"], b["budget_ms"]))
    # the runbook cost is derived, not sampled: the report runs 25 requests
    out["front_door_report"] = {"p50": None, "max": None, "weight": 3.0,
                                "budget_ms": out["mint_front_report"]["budget_ms"] * 8}
    print("  %-19s derived: 8 x heavy page budget      -> budget %6d ms"
          % ("front_door_report", out["front_door_report"]["budget_ms"]))
    dest = argv[2] if len(argv) > 2 else "time_budgets.json"
    with open(dest, "w") as f:
        json.dump(out, f, indent=2)
    print("  written: %s" % dest)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))

# time: real 2026-12-16T04:04:06.007Z  |  warped 2026-12-16T04:04:30.357Z (+00:00:16.134)  |  5.0x  |  saved 16.134s  |  real 00:00:08.067  |  modelled 00:00:24.202  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
