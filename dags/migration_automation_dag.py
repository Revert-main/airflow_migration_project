"""Migration automation DAG -- drives and summarises the project migration steps."""
__version__ = "1.0.0"


# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 20:27:15
from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule
from datetime import datetime, timedelta
from pathlib import Path
import json
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_summary import FAIL, PASS, summarise

PROJECT_ROOT = Path(__file__).resolve().parent.parent
SCANNER = PROJECT_ROOT / "airflow_migration_scanner.py"
DAGS_DIR = Path(__file__).resolve().parent
DATA_DIR = PROJECT_ROOT / "data"

@dag(
    dag_id='airflow_migration_automation',
    start_date=datetime(2026, 9, 21),
    schedule='@daily',
    catchup=False,
    description='Automated Migration Scanner DAG',
    default_args={
        'owner': 'migration_bot',
        'depends_on_past': False,
        'retries': 1,
        'retry_delay': timedelta(minutes=5),
    }
)
def migration_automation():
    
    @task
    def execute_scanner():
        # These run inside WSL, where a "C:\..." string is just a relative
        # filename containing backslashes. Derive the paths from __file__ so the
        # task works on both Windows and WSL.
        if not SCANNER.exists():
            raise FileNotFoundError(f"scanner not found: {SCANNER}")

        report = DATA_DIR / "migration_findings.json"
        DATA_DIR.mkdir(parents=True, exist_ok=True)

        # --fail-on-findings is what makes this task able to go red. The scanner
        # used to always exit 0, so a return-code check here was a no-op gate.
        result = subprocess.run(
            [sys.executable, str(SCANNER), str(DAGS_DIR),
             "--fail-on-findings", "1", "--json", str(report)],
            capture_output=True, text=True, cwd=str(PROJECT_ROOT),
        )
        print(result.stdout)
        if result.stderr:
            print(f"Errors: {result.stderr}")

        findings = None
        if report.exists():
            try:
                findings = json.loads(report.read_text(encoding="utf-8")).get("finding_count")
                print(f"report={report} finding_count={findings}")
            except (OSError, ValueError) as e:
                print(f"could not read {report}: {e}")

        if result.returncode == 2:
            raise RuntimeError(
                f"migration scanner found {findings} issue(s) in {DAGS_DIR}. "
                f"See {report} for the per-line list."
            )
        if result.returncode != 0:
            raise RuntimeError(
                f"airflow_migration_scanner.py failed (exit {result.returncode})"
            )
        return {"findings": findings, "report": str(report)}

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def report(result=None) -> dict:
        """Verdict block: how many migration issues the scanner found."""
        result = result or {}
        n = result.get("findings")
        overall = PASS if not n else FAIL
        return summarise(
            "airflow_migration_automation",
            "Airflow 2 to 3 migration scan of the dags/ directory",
            {
                "scanner exit was 0": PASS if not n else FAIL,
                "migration issues found": f"[FAIL] {n}" if n else PASS,
                "report file": result.get("report", "data/migration_findings.json"),
            },
            overall,
            ["each finding carries file:line and the check id in the JSON report"]
            if n
            else ["clean - no Airflow 3 migration issues detected"],
        )

    result = execute_scanner()
    report(result)

migration_automation()

