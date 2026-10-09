"""GCS deploy DAG - publish DAGs to Google Cloud Storage.

DELIBERATELY PAUSED. The GCS pipeline in this project is currently
non-functional and shipping it enabled would produce a green DAG that deploys
nothing:

  * deploy_out\\FORCE_LOCAL.txt exists, so gs_pipeline.ps1 always resolves the
    deploy target to 'local' and never contacts GCS.
  * In local mode it copies into deploy_out\\dags, which is NOT the folder the
    running Airflow parses (/mnt/c/.../dags), so a 'successful' run changes
    nothing.
  * GCS billing has never been activated (data/gcs_activation.log ends at
    "Billing still not active").
  * Three scripts disagree on the bucket name: gs://airflow-dags-bucket,
    gs://airflow-dags-bucket/dags, gs://airflow-dags-tr4200812.

Unpause only after FORCE_LOCAL.txt is removed and billing is enabled.
"""

from __future__ import annotations

import datetime
import shutil
import subprocess
from pathlib import Path

from airflow.decorators import dag, task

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
        """Refuse to deploy while the pipeline is known to be misconfigured.

        The refusal is written to be *acted on*. A preflight that only says "billing is
        not enabled" leaves the reader to work out that billing is a Google Cloud Console
        setting, that no amount of retrying will move it, and that the DAG has to be
        retriggered afterwards — which is the difference between a five-second fix and an
        afternoon of reading this file looking for a flag to set.

        Each blocker therefore carries the command or the page that clears it. Billing is
        the important one: it is a property of the GCP project, read from
        `gcloud beta billing projects describe`, and nothing in this repository can set
        it. Treating it as a retryable failure is why it sat here for weeks.
        """
        blockers: list[str] = []
        fixes: list[str] = []

        force_local = PROJECT_ROOT / "deploy_out" / "FORCE_LOCAL.txt"
        if force_local.exists():
            blockers.append(
                f"{force_local} exists - gs_pipeline.ps1 will resolve target to 'local'"
            )
            fixes.append(
                "delete it, or leave it: gcs_activate.ps1 removes it on its own once "
                "billing is live and the bucket exists"
            )

        if shutil.which("gcloud") is None and shutil.which("gcloud.cmd") is None:
            blockers.append("gcloud is not on PATH")
            fixes.append("install the Google Cloud CLI, or add it to PATH")

        import json

        state = PROJECT_ROOT / "data" / "gs_pipeline_state.json"
        billing_blocked = False
        if state.exists():
            try:
                data = json.loads(state.read_text(encoding="utf-8"))
            except Exception as exc:
                blockers.append(f"gs_pipeline_state.json is corrupt: {exc}")
            else:
                if data.get("billing_enabled") is False:
                    billing_blocked = True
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
                if data.get("gcs_activated") is False:
                    blockers.append("GCS has never been activated")
                    if not billing_blocked:
                        fixes.append("run pwsh -File gcs_activate.ps1")

        if blockers:
            message = ["GCS deploy preflight failed.", ""]
            for i, b in enumerate(blockers, 1):
                message.append(f"  {i}. {b}")
                if i - 1 < len(fixes):
                    message.append(f"     fix: {fixes[i - 1]}")
                message.append("")
            if billing_blocked:
                message += [
                    "Nothing here will change by retrying. The blocker is a billing "
                    "account that has to be reopened by someone with access to the Google "
                    "Cloud billing account.",
                    "",
                    "After it is open, the rest is automatic: gcs_watch.ps1 polls every "
                    "two hours and runs gcs_activate.ps1, which creates the bucket, grants "
                    "IAM and removes FORCE_LOCAL.txt. To do it now instead of waiting:",
                    "  pwsh -File gcs_activate.ps1",
                    "",
                    "This DAG is also created paused and has schedule=None, so retrigger it "
                    "from the UI or the CLI once activation has succeeded.",
                ]
            raise RuntimeError("\n".join(message))
        print("preflight clear")
        return {"ok": True}

    @task
    def run_deploy() -> str:
        """gs_pipeline.ps1 -Mode all, via Windows PowerShell interop."""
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
             "-File", _to_windows_path(script), "-Mode", "all"],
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
