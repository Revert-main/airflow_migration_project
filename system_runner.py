import subprocess
import logging
import sys
from datetime import datetime

# Configuration: Define command batches
# Format: { "Batch Name": ["Command 1", "Command 2", ...] }
COMMAND_BATCHES = {
    "1_SETUP_AND_CONFIG": [
        "python infinity_blueprint/blueprint_engine.py --verify",
        "python infinity_core/absolute_core.py --init"
    ],
    "2_PLANNING_PHASE": [
        "python infinity_core/infinity_scheduler.py --plan",
        "python mep_proto/schemas/validate_schema.py" # Assuming a validation script exists
    ],
    "3_EXECUTION_PHASE": [
        "airflow dags trigger migration_automation_dag",
        "python infinity_core/infinity_guardian.py --monitor"
    ],
    "4_SAFETY_BACKUP": [
        "python infinity_backup/backup_manager.py --snapshot"
    ]
}

# Setup Logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s',
    handlers=[
        logging.FileHandler(f"system_run_{datetime.now().strftime('%Y%m%d_%H%M%S')}.log"),
        logging.StreamHandler(sys.stdout)
    ]
)

def run_command(command):
    """Executes a shell command and returns success status."""
    logging.info(f"Running: {command}")
    try:
        # Use shell=True for Windows compatibility with airflow/python commands
        result = subprocess.run(command, shell=True, check=True, capture_output=True, text=True)
        logging.info(f"SUCCESS: {command}")
        if result.stdout:
            logging.debug(f"Output: {result.stdout}")
        return True
    except subprocess.CalledProcessError as e:
        logging.error(f"FAILED: {command}")
        logging.error(f"Error Output: {e.stderr}")
        return False

def main():
    logging.info("=== Starting Airflow Migration System Runner ===")
    
    for batch_name, commands in COMMAND_BATCHES.items():
        logging.info(f"\n--- Executing Batch: {batch_name} ---")
        
        for cmd in commands:
            success = run_command(cmd)
            if not success:
                logging.error(f"Batch {batch_name} failed at command: {cmd}")
                logging.error("Stopping all subsequent operations to prevent data corruption.")
                sys.exit(1)
                
    logging.info("\n=== All Batches Completed Successfully! ===")

if __name__ == "__main__":
    main()
