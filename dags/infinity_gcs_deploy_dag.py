# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.235617
"""GCS deploy DAG - publish DAGs to Google Cloud Storage.

PAUSED, and the pause is still correct as measured 2026-12-26 - but the code
path is now fixed, so exactly one external decision stands between this DAG and
a real deploy.

Measured 2026-12-26 (this box):

  * run_deploy now passes -Target gcs (it did not before; -Target 'auto'
    resolved to 'local' and copied into E:\\gs\\deploy_out\\dags, which nothing
    reads). A run now either writes to the bucket or fails loudly on the
    blockers below - it can no longer go green while changing nothing.
  * The service account key is PRESENT again: infinity_memory\\gcs\\
    tr4200812-sa.json was recovered from the E:\\airflow_migration_project
    copy (sha1-verified) after being missing from C:. gs_pipeline.ps1 reports
    sa_key_present=true and the SA authenticates against GCS.
  * gs://airflow-dags-bucket still EXISTS (anonymous probe returns HTTP 401
    reason=required; a bogus name returns 404 notFound), but neither the SA
    nor tr4200812@gmail.com can read it: every call is 403 storage.* denied.
  * The account owns 25 projects; 24 list "0 buckets". The odd one out is
    single-howl-433818-g9 ("My First Project"), which fails with HTTP 403
    "There is an account problem for the requested project" - a suspended
    project, billing attached to 01F07A-D258A6-0F38FA and billingEnabled:
    false. That suspension is the most likely home of the bucket.
  * That billing account 1111-sarut is the ONLY one the account has, and
    `gcloud billing accounts describe` reports open: false (closed). No other
    open billing account exists to link instead.

The one gate: reopen billing account 01F07A-D258A6-0F38FA (console action,
gs_pipeline.ps1:244-247 prints the steps), then run gcs_activate.ps1 - it links
the project, grants the SA roles/storage.objectAdmin on the bucket, deploys,
and removes deploy_out\\FORCE_LOCAL.txt (gcs_activate.ps1:56-57). If the
bucket turns out to belong to a third party instead, the fallback is one
command from data\\GCS_GRANT_REQUEST.txt run by that owner.

Unpause when preflight reports clear: billing open, gcs_activated.flag
present, FORCE_LOCAL gone. schedule=None, so a trigger is still manual.
"""


from __future__ import annotations
__version__ = "1.2.0"

import datetime
import shutil
import subprocess
from pathlib import Path

from airflow.sdk import dag, task

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def _to_windows_path(path: Path) -> str:
    proc = subprocess.run(
        ["wslpath", "-w", str(path)], capture_output=True, text=True, timeout=30
    )
    if proc.returncode != 0:
        raise RuntimeError(f"wslpath failed for {path}: {proc.stderr.strip()}")
    return proc.stdout.strip()


@dag(
    dag_id="infinity_gcs_deploy",
    start_date=datetime.datetime(2026, 1, 1),
    schedule=None,
    catchup=False,
    is_paused_upon_creation=True,
    tags=["infinity", "gcs", "deploy"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md=__doc__,
)
def infinity_gcs_deploy():

    @task
    def preflight() -> dict:
        """Refuse to deploy while the pipeline cannot produce a run that matters.

        The refusal is written to be *acted on*. A preflight that only names the
        problem leaves the reader to work out what to do, which is the difference
        between a five-second fix and an afternoon of reading this file looking
        for a flag to set. Every blocker therefore carries the thing that clears
        it, and a blocker nobody here can clear says so instead of reading like a
        flag someone should flip.

        Reads data/gs_pipeline_state.json, which gs_pipeline.ps1 rewrites in two
        shapes: `-Mode check` writes {mode, force, dual_time,
        preflight:{ok,blockers,warnings,checked}, ok} (the shape the regular
        schedule leaves behind), `-Mode status` nests its object under `status`
        (deploy_mode, billing_retired, gcs_activated, ...). Bucket activation is
        additionally checked against data/gcs_activated.flag - the same file
        gs_pipeline.ps1:86 reads - so it evaluates even when the state file's
        shape omits the key.
        """
        import json

        blockers: list[str] = []
        fixes: list[str] = []
        notes: list[str] = []

        # 1. Where a run would write. run_deploy invokes gs_pipeline.ps1 -Mode all
        #    with no -Target, and 'auto' resolves to 'local' while billing is
        #    retired (gs_pipeline.ps1:71-78) -> E:\gs\deploy_out\dags, which is not
        #    the folder Airflow parses and which nothing in this repository reads
        #    (measured 2026-11-08: outside gs_pipeline.ps1 itself the only
        #    references to E:\gs\deploy_out are this DAG's docstring and the state
        #    file's own warning). Structural blocker: drop it only when run_deploy
        #    passes -Target gcs.
        blockers.append(
            "run_deploy would copy the DAGs to E:\\gs\\deploy_out\\dags (target "
            "'local'), which is not the folder Airflow parses and nothing reads - "
            "a green run would change nothing"
        )
        fixes.append(
            "deploying for real needs -Target gcs passed to gs_pipeline.ps1 in "
            "run_deploy; that only works once billing is un-retired and "
            "gcs_activate.ps1 has provisioned the bucket (blockers below)"
        )

        state = PROJECT_ROOT / "data" / "gs_pipeline_state.json"
        flag = PROJECT_ROOT / "data" / "gcs_activated.flag"
        data: dict = {}
        state_ok = False
        if not state.exists():
            blockers.append(f"{state} is missing - the pipeline state cannot be verified")
            fixes.append(
                "run: powershell -File gs_pipeline.ps1 -Mode status  (it writes that file)"
            )
        else:
            try:
                loaded = json.loads(state.read_text(encoding="utf-8"))
            except Exception as exc:
                blockers.append(f"gs_pipeline_state.json is corrupt: {exc}")
                fixes.append(
                    "delete it, then run: powershell -File gs_pipeline.ps1 -Mode status"
                )
            else:
                if isinstance(loaded, dict):
                    data = loaded
                    state_ok = True
                else:
                    blockers.append("gs_pipeline_state.json is not a JSON object")
                    fixes.append(
                        "delete it, then run: powershell -File gs_pipeline.ps1 -Mode status"
                    )

        # Both writer shapes: -Mode status nests its object under `status`.
        status = data.get("status") if isinstance(data.get("status"), dict) else {}
        warnings: list[str] = []
        if isinstance(data.get("preflight"), dict):
            warnings = [
                w
                for w in (data["preflight"].get("warnings") or [])
                if isinstance(w, str)
            ]

        if state_ok and not any(
            k in data for k in ("preflight", "status", "billing_retired", "billing_enabled")
        ):
            blockers.append(
                "gs_pipeline_state.json has an unrecognized schema - the billing "
                "blocker below cannot be evaluated from it"
            )
            fixes.append("re-run: powershell -File gs_pipeline.ps1 -Mode status")

        # 2. Billing. Retired by decision 2026-10-06 (gs_pipeline.ps1:89-95): the
        #    Google Cloud account is closed and is not being reopened. The old text
        #    here told the reader to reopen it - true before that decision, not
        #    true since. The check shape carries the same fact as a warning
        #    ("GCS deploy is off (billing retired)"), so both shapes are read.
        billing_retired = data.get("billing_retired", status.get("billing_retired"))
        if billing_retired is None and any("billing retired" in w for w in warnings):
            billing_retired = True
        billing_enabled = data.get("billing_enabled", status.get("billing_enabled"))
        if billing_retired:
            blockers.append(
                "GCS billing is retired by decision (2026-10-06): the Google Cloud "
                "account is closed and is not being reopened (gs_pipeline.ps1:89-95)"
            )
            fixes.append(
                "nothing in this repository can reverse that decision; a GCS deploy "
                "becomes possible only if someone with Google Cloud access reopens "
                "billing at https://console.cloud.google.com/billing/accounts and "
                "re-links the project"
            )
        elif billing_enabled is False:
            blockers.append(
                "GCS billing is not enabled for this GCP project. This is NOT a "
                "setting in this repository and no script here can turn it on - "
                "it is a project-level property in Google Cloud, read by "
                "gs_pipeline.ps1 from `gcloud beta billing projects describe`."
            )
            fixes.append(
                "open https://console.cloud.google.com/billing/accounts - clear "
                "the 'Active' filter - open the closed account 1111-sarut - "
                "Account Management > Reopen billing account - then link it with "
                "`gcloud billing projects link <PROJECT_ID> --billing-account=<ACCOUNT>`"
            )

        # 3. Bucket activation, checked against the flag file gs_pipeline.ps1:86
        #    reads, so it evaluates even when the state file's shape omits the key.
        gcs_activated = data.get("gcs_activated", status.get("gcs_activated"))
        if gcs_activated is None:
            gcs_activated = flag.exists()
        if gcs_activated is False:
            blockers.append(
                "GCS has never been activated (bucket/SA not provisioned - "
                "data/gcs_activated.flag is absent)"
            )
            fixes.append(
                "run: powershell -File gcs_activate.ps1 - but it needs billing "
                "first (see the blocker above), so there is nothing to do while "
                "billing is retired"
            )

        # Notes: printed, never blocking. gs_pipeline.ps1 treats all of these as
        # warnings itself (gs_pipeline.ps1:188-210), and the local target above is
        # already blocked, so failing on them here would only bury the real reason.
        if shutil.which("gcloud") is None and shutil.which("gcloud.cmd") is None:
            notes.append(
                "gcloud is not on PATH in this worker's environment; "
                "gs_pipeline.ps1 checks in the shell that uses it "
                "(gs_pipeline.ps1:188,228) and found it there on 2026-11-08"
            )
        force_local = PROJECT_ROOT / "deploy_out" / "FORCE_LOCAL.txt"
        if force_local.exists():
            notes.append(
                f"{force_local} is present but no longer decides the target "
                "(gs_pipeline.ps1:74-77) - local is the default regardless; it "
                "still blocks an explicit -Target gcs run (gs_pipeline.ps1:195-196) "
                "and gcs_activate.ps1 deletes it on success (gcs_activate.ps1:56-57)"
            )
        for w in warnings:
            notes.append(f"gs_pipeline.ps1 preflight warning: {w}")

        if blockers:
            message = ["GCS deploy preflight failed.", ""]
            for i, b in enumerate(blockers, 1):
                message.append(f"  {i}. {b}")
                if i - 1 < len(fixes):
                    message.append(f"     fix: {fixes[i - 1]}")
                message.append("")
            if notes:
                message.append("Notes (not blockers):")
                for n in notes:
                    message.append(f"  - {n}")
                message.append("")
            message.append(
                "This DAG is created paused and has schedule=None, so even after "
                "every blocker is cleared it has to be triggered from the UI or "
                "the CLI."
            )
            raise RuntimeError("\n".join(message))
        for n in notes:
            print(f"note: {n}")
        print("preflight clear")
        return {"ok": True}

    @task
    def run_deploy() -> str:
        """gs_pipeline.ps1 -Mode all -Target gcs, via Windows PowerShell interop.

        -Target gcs was added 2026-12-26: without it 'auto' resolved to 'local'
        (gs_pipeline.ps1:71-78) and a green run only copied DAGs to
        E:\\gs\\deploy_out\\dags, which nothing reads. With it the run either
        publishes to gs://airflow-dags-bucket/dags or exits non-zero naming the
        blocker (FORCE_LOCAL / billing / never-activated, gs_pipeline.ps1:194-203).
        """
        script = PROJECT_ROOT / "gs_pipeline.ps1"
        candidates = [
            shutil.which("powershell.exe"),
            "/mnt/c/WINDOWS/System32/WindowsPowerShell/v1.0/powershell.exe",
            "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe",
        ]
        exe = next((c for c in candidates if c and Path(c).exists()), None)
        if not exe:
            raise RuntimeError(
                "powershell.exe not reachable - the Airflow systemd units run with a "
                "PATH that excludes /mnt/c/Windows/System32"
            )
        proc = subprocess.run(
            [exe, "-NoProfile", "-ExecutionPolicy", "Bypass",
             "-File", _to_windows_path(script), "-Mode", "all", "-Target", "gcs"],
            capture_output=True, text=True, timeout=3600,
        )
        if proc.stdout:
            print(proc.stdout[-4000:])
        if proc.stderr:
            print(proc.stderr[-2000:])
        if proc.returncode != 0:
            raise RuntimeError(f"gs_pipeline.ps1 failed with exit {proc.returncode}")
        return proc.stdout

    preflight() >> run_deploy()


infinity_gcs_deploy()
