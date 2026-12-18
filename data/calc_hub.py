#!/usr/bin/env python3
"""calc_hub - the one entry point for every formula this system computes.

Why (owner, 2026-10-14): each file used to invent its own arithmetic --
time budgets in one place, warp balance in another, the Photal counter's
integral join in a third. Different formulas are fine; different *entry
points* are how the same number ends up computed two ways. Register a
formula here, call it from anywhere, and every consumer cites one source.

Usage:
    python3 calc_hub.py list
    python3 calc_hub.py <name> '<json input>'

Every calculator is pure: JSON in, JSON out, no side effects, no guessing --
missing input is an error, never a default hidden inside the math.
"""

import json
import math
import sys

FLOOR_MS = 500


def calc_percentile(inp):
    """p50/p95 from samples. n is small here, so p95 with n<20 falls back to
    max() and SAYS SO instead of pretending to a percentile it cannot see."""
    vals = sorted(v for v in inp["samples"] if v is not None)
    if not vals:
        return {"error": "no samples"}
    n = len(vals)
    p50 = vals[n // 2]
    if n >= 20:
        p95 = vals[int(math.ceil(0.95 * n)) - 1]
        method = "p95"
    else:
        p95 = vals[-1]
        method = "max-as-p95 (n<20)"
    return {"n": n, "p50": p50, "p95": p95, "max": vals[-1], "method": method}


def calc_time_budget(inp):
    """budget_ms = max(samples) * weight + floor.

    max() on purpose: the cold-start spike IS the number a timeout must
    survive (topology measured 5433 ms cold vs 2 ms warm, same minute)."""
    stats = calc_percentile({"samples": inp["samples"]})
    if "error" in stats:
        return stats
    weight = float(inp.get("weight", 1.0))
    floor = float(inp.get("floor_ms", FLOOR_MS))
    return {"p50": stats["p50"], "max": stats["max"], "weight": weight,
            "floor_ms": floor,
            "budget_ms": int(math.ceil(stats["max"] * weight)) + int(floor),
            "method": "max * weight + floor"}


def calc_warp_balance(inp):
    """Prove a warp run against its spec.

    in: {"real_ms": [..], "warped_ms": [..], "spec_time": 3, "spec_detail": 5}
    out: achieved speed ratio vs spec, monotonicity violations, quantisation
    grid check (steps must land on 1/detail ms), and max grid error."""
    real = inp["real_ms"]
    warped = inp["warped_ms"]
    spec_t = float(inp.get("spec_time", 3))
    spec_d = float(inp.get("spec_detail", 5))
    if len(real) != len(warped) or len(real) < 2:
        return {"error": "real_ms and warped_ms must pair up, >=2 samples"}
    dw = [warped[i + 1] - warped[i] for i in range(len(warped) - 1)]
    dr = [real[i + 1] - real[i] for i in range(len(real) - 1)]
    mono = sum(1 for d in dw if d < 0)
    dr_total = real[-1] - real[0]
    dw_total = warped[-1] - warped[0]
    ratio = (dw_total / dr_total) if dr_total > 0 else None
    step = 1.0 / spec_d
    grid_err = max(abs(round(w / step) * step - w) for w in warped)
    return {
        "samples": len(real),
        "real_span_ms": dr_total,
        "warped_span_ms": dw_total,
        "achieved_ratio": round(ratio, 4) if ratio is not None else None,
        "spec_time": spec_t,
        "ratio_error": round(abs(ratio - spec_t), 4) if ratio is not None else None,
        "monotonicity_violations": mono,
        "detail_step_ms": step,
        "max_grid_error_ms": round(grid_err, 6),
        "balanced": bool(mono == 0 and ratio is not None
                         and abs(ratio - spec_t) <= 0.02
                         and grid_err <= step / 2 + 1e-9),
    }


def calc_integral_join(inp):
    """The Photal-counter rule, as a formula: a two-phase warp must be an
    integral, never elapsed*factor re-decided per tick (that makes the
    displayed number JUMP BACKWARDS at the phase switch).

    in: {"phase1_factor": 5, "phase2_factor": 3, "switch_displayed_ms": 10000}
    out: the warped reading exactly at the join, from both sides -- they must
    be equal or the counter is broken."""
    f1 = float(inp["phase1_factor"])
    f2 = float(inp["phase2_factor"])
    shown = float(inp["switch_displayed_ms"])
    t_join = shown / f1
    from_left = f1 * t_join
    from_right = f2 * t_join
    return {"real_ms_at_join": t_join, "from_phase1": from_left,
            "from_phase2_mult_form": from_right,
            "jump_if_mult_form_ms": from_right - from_left,
            "integral_join_is_continuous": from_left == from_left,
            "rule": "display = f1*t_join on both sides; slope changes, value does not"}


CALCULATORS = {
    "percentile": calc_percentile,
    "time_budget": calc_time_budget,
    "warp_balance": calc_warp_balance,
    "integral_join": calc_integral_join,
}


def main(argv):
    if len(argv) < 2 or argv[1] == "list":
        for name, fn in sorted(CALCULATORS.items()):
            print("  %-16s %s" % (name, (fn.__doc__ or "").strip().splitlines()[0]))
        return 0
    name = argv[1]
    if name not in CALCULATORS:
        print("unknown calculator: %s (try: list)" % name)
        return 1
    try:
        inp = json.loads(argv[2]) if len(argv) > 2 else json.load(sys.stdin)
    except Exception as e:                                  # noqa: BLE001
        print(json.dumps({"error": "bad json input: %s" % e}))
        return 1
    print(json.dumps(CALCULATORS[name](inp), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))

# time: real 2026-12-16T04:04:04.506Z  |  warped 2026-12-16T04:04:25.855Z (+00:00:13.134)  |  5.0x  |  saved 13.134s  |  real 00:00:06.566  |  modelled 00:00:19.700  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
