# ---------------------------------------------------------------------------
# File        : infinity_core/infinity_scheduler.py
# Description : Time-based task scheduler, emulating Airflow DAG scheduling
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
import os
import subprocess
import json
import time
import schedule
from timesteam.timestamp_generator import get_timestamp

class InfinityScheduler:
    def __init__(self):
        self.root_dir = r"F:\Users\User\airflow_migration_project"
        self.venv_python = os.path.join(self.root_dir, ".venv", "Scripts", "python.exe")
        self.core_script = os.path.join(self.root_dir, "infinity_core", "absolute_core.py")
        self.choco_bridge = os.path.join(self.root_dir, "infinity_core", "choco_bridge.py")
        self.github_bridge = os.path.join(self.root_dir, "infinity_core", "github_bridge.py")
        self.backup_manager = os.path.join(self.root_dir, "infinity_backup", "backup_manager.py")

    def run_task(self, script_path, task_name):
        print(f"[{get_timestamp()}] [SCHEDULER] Executing Task: {task_name}...")
        try:
            subprocess.run([self.venv_python, script_path], check=True)
            print(f"[{get_timestamp()}] [SCHEDULER] Task {task_name} completed successfully.")
        except Exception as e:
            print(f"[{get_timestamp()}] [SCHEDULER] Task {task_name} failed: {e}")

    def start(self):
        # Emulate Airflow DAGs with a local schedule table
        schedule.every(1).hours.do(self.run_task, self.core_script, "Core Integrity Check")
        schedule.every(6).hours.do(self.run_task, self.choco_bridge, "Chocolatey Sync")
        schedule.every(6).hours.do(self.run_task, self.github_bridge, "GitHub Sync")
        schedule.every().day.at("00:00").do(self.run_task, self.backup_manager, "Daily Full Backup")

        print(f"[{get_timestamp()}] [SCHEDULER] Infinity Scheduler is active. Waiting for tasks...")
        while True:
            schedule.run_pending()
            time.sleep(60)

if __name__ == "__main__":
    scheduler = InfinityScheduler()
    scheduler.start()