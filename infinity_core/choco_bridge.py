# ---------------------------------------------------------------------------
# File        : infinity_core/choco_bridge.py
# Description : Chocolatey <-> SARA-INFINITY bridge (health, sync, deps)
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
import os
import subprocess
import json
from timesteam.timestamp_generator import get_timestamp

class ChocoInfinityBridge:
    def __init__(self):
        self.root_dir = r"F:\Users\User\airflow_migration_project"
        self.choco_path = r"C:\ProgramData\chocolatey"
        self.bridge_log = os.path.join(self.root_dir, "infinity_memory", "choco_bridge_ledger.json")
        self.venv_python = os.path.join(self.root_dir, ".venv", "Scripts", "python.exe")

    def log_event(self, action, status, details):
        """Append an event to the Chocolatey bridge ledger."""
        timestamp = get_timestamp()
        entry = {
            "timestamp": timestamp,
            "bridge": "Chocolatey",
            "action": action,
            "status": status,
            "details": details
        }
        try:
            with open(self.bridge_log, 'a', encoding='utf-8') as f:
                f.write(json.dumps(entry, ensure_ascii=False) + "\n")
        except Exception as e:
            print(f"Bridge Log Error: {e}")

    def check_choco_health(self):
        """Verify the Chocolatey installation on this Windows host."""
        if os.path.exists(self.choco_path):
            self.log_event("HEALTH_CHECK", "SUCCESS", f"Chocolatey found at {self.choco_path}")
            return True
        else:
            self.log_event("HEALTH_CHECK", "CRITICAL", "Chocolatey directory missing!")
            return False

    def sync_package_state(self):
        """Pull the local package list from Choco to audit Infinity deps."""
        try:
            result = subprocess.run(["choco", "list", "--local"], capture_output=True, text=True, shell=True)
            if result.returncode == 0:
                self.log_event("PACKAGE_SYNC", "SUCCESS", "Local packages synchronized")
                return result.stdout
            else:
                self.log_event("PACKAGE_SYNC", "ERROR", result.stderr)
                return None
        except Exception as e:
            self.log_event("PACKAGE_SYNC", "EXCEPTION", str(e))
            return None

    def ensure_infinity_deps(self, packages):
        """Verify and auto-install the software SARA-INFINITY needs via Choco."""
        for pkg in packages:
            try:
                self.log_event("DEP_CHECK", "INFO", f"Checking package: {pkg}")
                subprocess.run(["choco", "install", pkg, "-y"], shell=True)
                self.log_event("DEP_INSTALL", "SUCCESS", f"Package {pkg} ensured")
            except Exception as e:
                self.log_event("DEP_INSTALL", "ERROR", f"Failed to install {pkg}: {str(e)}")

if __name__ == "__main__":
    bridge = ChocoInfinityBridge()
    print(f"[{get_timestamp()}] [BRIDGE] Initializing Chocolatey Infinity Bridge...")

    if bridge.check_choco_health():
        print("[BRIDGE] Connection Established: C:\\ProgramData\\chocolatey")
        bridge.ensure_infinity_deps(["git", "python"])
    else:
        print("[BRIDGE] Connection Failed: Chocolatey not found.")