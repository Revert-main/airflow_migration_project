import subprocess
import sys
import os
from datetime import datetime

def run_migration_bg():
    log_file = "F:\\Users\\User\\airflow_migration_project\\new_data_log.txt"
    scanner_path = "F:\\Users\\User\\airflow_migration_project\\airflow_migration_scanner.py"
    dags_path = "F:\\Users\\User\\airflow_migration_project\\dags"
    
    print(f"Starting migration scanner in background... Logs: {log_file}")
    
    with open(log_file, "a", encoding="utf-8") as log:
        log.write(f"\n--- Migration Started at {datetime.now()} ---\n")
        process = subprocess.Popen(
            [sys.executable, scanner_path, dags_path],
            stdout=log,
            stderr=log,
            text=True
        )
        print(f"Process started with PID: {process.pid}")

if __name__ == "__main__":
    run_migration_bg()
