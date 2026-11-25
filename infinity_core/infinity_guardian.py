import os
import subprocess
import json
from datetime import datetime

class SaraGuardian:
    def __init__(self):
        self.root_dir = r"F:\Users\User\airflow_migration_project"
        self.api_server_path = os.path.join(self.root_dir, "infinity_api", "api_server.py")
        self.venv_python = os.path.join(self.root_dir, ".venv", "Scripts", "python.exe")

    def check_api_health(self):
        import requests
        try:
            res = requests.get("http://localhost:5000/status", timeout=5)
            return res.status_code == 200
        except:
            return False

    def ensure_api_running(self):
        if not self.check_api_health():
            print(f"[{datetime.now()}] API Offline. Restarting...")
            subprocess.Popen([self.venv_python, self.api_server_path], shell=True)

    def watch(self):
        while True:
            self.ensure_api_running()
            import time
            time.sleep(60)

if __name__ == "__main__":
    guardian = SaraGuardian()
    guardian.watch()
