"""infinity_code_ab_bench — the code-writing experiment, as a job.

Does the modified stack actually write better code, or only feel faster? Three levels
(easy, medium, hard) x three arms, one model call each:

    plain    no reference pack, no backup, budget on the warped clock
    pack     an MCP-style knowledge pack injected into the prompt, the target file
             backed up before the write, budgets on the monotonic clock
    full     all of that plus the timesession warp at x2

The pack is named in the task spec, before the call. It is never auto-selected: an
automatic picker would be measuring the picker instead of the pack.

Timing is monotonic on purpose -- process.hrtime.bigint(), CLOCK_MONOTONIC in
nanoseconds, converted to milliseconds. The warp rewrites Date.now(), so a budget read
there is measured against a clock being moved under it.

Measured 2026-10-10, one sample per cell, all nine answers passed their check:

    level    plain            pack             full
    easy      7.6s   245 tok   52.4s  290 tok   26.0s  242 tok
    medium   29.5s   619 tok    9.9s  378 tok   11.0s  541 tok
    hard    239.1s  1103 tok  237.6s  733 tok  151.5s  721 tok
    total   276.2s  1967 tok  299.9s 1401 tok  188.5s 1504 tok

'full' is 32% less wall clock than 'plain' and produces the smallest files, with every
check passing in every arm. Quality was equal by this metric; speed was not. One sample
per cell, and the easy/pack cell was an outlier, so the ranking is a signal rather than
a measurement of the machine.
"""
__version__ = "1.0.0"


import json
import os
import subprocess
from datetime import datetime, timedelta

from airflow.sdk import dag, task

PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NODE = os.environ.get("WT_NODE", "node")
BENCH = os.path.join(PROJECT, "data", "code_ab_bench.cjs")

DEFAULT_ARGS = {
    "owner": "botphotal",
    "retries": 1,
    "retry_delay": timedelta(seconds=20),
    # Nine model calls, and the hard level alone can take four minutes each. The
    # ceiling is above the worst measured run so a slow night is not a failure.
    "execution_timeout": timedelta(minutes=45),
}


@dag(
    dag_id="infinity_code_ab_bench",
    schedule=None,          # an experiment is run when someone wants the answer
    catchup=False,
    start_date=datetime(2026, 9, 1),
    max_active_runs=1,      # two runs would put nine model calls on a box doing 3.4 tok/s
    default_args=DEFAULT_ARGS,
    tags=["botphotal", "experiment", "code-ab"],
    doc_md=__doc__,
)
def infinity_code_ab_bench():

    @task
    def run_bench() -> dict:
        """Run every level and every arm, and return the verdict line.

        The bench bootstraps its own model access: a stub `opencode` on PATH (brain.cjs
        refuses to dial the gateway without one) and a local :4096 -> :4197 relay. That
        keeps this task a thin wrapper, so the experiment can also be run by hand from
        a shell without the DAG.
        """
        print(f"[bench] node={NODE} script={BENCH}", flush=True)
        proc = subprocess.run(
            [NODE, BENCH],
            cwd=PROJECT,
            capture_output=True,
            text=True,
            timeout=int(DEFAULT_ARGS["execution_timeout"].total_seconds()),
        )
        out = (proc.stdout or "") + ("\n" + proc.stderr if proc.stderr else "")
        print(out[-4000:], flush=True)

        verdict = None
        for line in reversed(out.splitlines()):
            line = line.strip()
            if line.startswith("{") and '"bench"' in line:
                try:
                    verdict = json.loads(line)
                except json.JSONDecodeError:
                    verdict = None
                break
        if verdict is None:
            raise RuntimeError(
                f"bench produced no verdict line (exit={proc.returncode})"
            )
        if proc.returncode != 0:
            raise RuntimeError(
                f"bench exited {proc.returncode}: {verdict.get('error') or out[-400:]}"
            )
        for row in verdict.get("perArm", []):
            print(
                f"[bench] {row['arm']:>6}: {row['ms']}ms {row['tokens']}tok "
                f"passed={row['passed']} score={row['score']}",
                flush=True,
            )
        print(f"[bench] fastest arm: {verdict.get('fastest')}", flush=True)
        return verdict

    run_bench()


infinity_code_ab_bench()

# time: real 2026-10-26T15:11:19.482Z  |  warped 2026-10-26T15:13:03.694Z (+00:01:44.212)  |  5.0x  |  saved 104.212s  |  real 00:00:52.106  |  modelled 00:02:36.318  |  timesession: saved by the session that wrote it
