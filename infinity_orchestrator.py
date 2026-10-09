import subprocess
import time
import logging
import sys
from datetime import datetime

# ==========================================
# GLOBAL CONFIGURATION
# ==========================================
PROJECT_ROOT = "C:\\Users\\User\\airflow_migration_project"
LOG_FILE = f"{PROJECT_ROOT}\\system_full_auto_{datetime.now().strftime('%Y%m%d_%H%M%S')}.log"

# Automation Pipeline Definition
PIPELINE = [
    {
        "stage": "CONTROL_PLANE",
        "desc": "Initializing Blueprint & API Server",
        "commands": [
            # blueprint_engine.py takes no arguments - it only synchronises on import.
            # The old --auto-init flag was ignored, so the call worked by accident.
            "python infinity_blueprint/blueprint_engine.py",
            "python infinity_api/api_server.py --start-background"
        ],
        "critical": True
    },
    {
        "stage": "LOGIC_PLANE",
        "desc": "Orchestrating Job Schedule & Validation",
        "commands": [
            "python infinity_core/absolute_core.py --sync-blueprint",
            "python infinity_core/infinity_scheduler.py --auto-schedule",
            "python mep_proto/schemas/validate_all.py"
        ],
        "critical": True
    },
    {
        "stage": "DATA_PLANE",
        "desc": "Executing Airflow Migration DAGs",
        "commands": [
            # dag_id is airflow_migration_automation (dags/migration_automation_dag.py:14).
            # The old value "migration_automation_dag" matched no DAG at all, so this
            # trigger silently did nothing on every run.
            "airflow dags trigger airflow_migration_automation",
            "python infinity_core/infinity_guardian.py --wait-until-complete"
        ],
        "critical": False # If failure here, we can still try to backup
    },
    {
        "stage": "SAFETY_PLANE",
        "desc": "Final System Snapshot & Backup",
        "commands": [
            "python infinity_backup/backup_manager.py --full-snapshot"
        ],
        "critical": True
    }
]

# Setup logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] [%(stage)s] %(message)s',
    handlers=[logging.FileHandler(LOG_FILE), logging.StreamHandler(sys.stdout)]
)

def log_event(stage, message, level="info"):
    extra = {'stage': stage}
    if level == "info": logging.info(message, extra=extra)
    elif level == "error": logging.error(message, extra=extra)
    elif level == "warn": logging.warning(message, extra=extra)

def execute_step(command, stage):
    """Executes command with retry logic"""
    retries = 3
    for i in range(retries):
        try:
            log_event(stage, f"Executing: {command} (Attempt {i+1}/{retries})")
            result = subprocess.run(command, shell=True, check=True, capture_output=True, text=True)
            return True
        except subprocess.CalledProcessError as e:
            log_event(stage, f"Command failed: {e.stderr}", "error")
            if i < retries - 1:
                time.sleep(5) # Wait before retry
            else:
                return False

def main():
    start_time = datetime.now()
    log_event("SYSTEM", "🚀 STARTING FULL AUTOMATION HUB", "info")
    
    try:
        for step in PIPELINE:
            stage_name = step["stage"]
            log_event(stage_name, f"Entering Stage: {step['desc']}")
            
            for cmd in step["commands"]:
                success = execute_step(cmd, stage_name)
                if not success and step["critical"]:
                    log_event(stage_name, "CRITICAL FAILURE! Stopping system to protect data.", "error")
                    sys.exit(1)
                elif not success:
                    log_event(stage_name, "Non-critical failure. Continuing to next step...", "warn")
            
            log_event(stage_name, "Stage completed successfully.")
            
        end_time = datetime.now()
        duration = end_time - start_time
        log_event("SYSTEM", f"✅ FULL AUTOMATION COMPLETE! Total duration: {duration}", "info")
        
    except KeyboardInterrupt:
        log_event("SYSTEM", "🛑 Process interrupted by user.", "error")
        sys.exit(1)

if __name__ == "__main__":
    main()
