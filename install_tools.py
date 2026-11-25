# ---------------------------------------------------------------------------
# File        : install_tools.py
# Description : Root Python environment + system tools via Chocolatey bridge
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
import os
import subprocess
import sys
from timesteam.timestamp_generator import get_timestamp

class InstallToolsRoot:
    def __init__(self):
        self.root_dir = r"F:\Users\User\airflow_migration_project"
        self.venv_python = os.path.join(self.root_dir, ".venv", "Scripts", "python.exe")
        self.choco_bridge_path = os.path.join(self.root_dir, "infinity_core", "choco_bridge.py")

    def log(self, message, level="INFO"):
        print(f"[{get_timestamp()}] [{level}] INSTALL-TOOLS: {message}")

    def root_python_env(self):
        """Verify and complete the root Python environment."""
        self.log("Rooting Python Environment...")
        try:
            if not os.path.exists(self.venv_python):
                self.log("Virtual Environment not found! Creating one...", "WARNING")
                subprocess.run([sys.executable, "-m", "venv", os.path.join(self.root_dir, ".venv")], check=True)

            self.log("Updating core pip packages...")
            subprocess.run([self.venv_python, "-m", "pip", "install", "--upgrade", "pip"], check=True)

            # Core libraries required by SARA-INFINITY
            core_libs = ["flask", "requests", "psutil", "pyyaml"]
            for lib in core_libs:
                subprocess.run([self.venv_python, "-m", "pip", "install", lib], check=True)

            self.log("Python Environment Rooted Successfully.", "SUCCESS")
            return True
        except Exception as e:
            self.log(f"Python Rooting failed: {e}", "ERROR")
            return False

    def root_system_tools(self):
        """Link and grant system-tool access through the Chocolatey Bridge."""
        self.log("Rooting System Tools via Choco Bridge...")
        try:
            if os.path.exists(self.choco_bridge_path):
                subprocess.run([self.venv_python, self.choco_bridge_path], check=True)
                self.log("System Tools Rooted via Bridge.", "SUCCESS")
                return True
            else:
                self.log("Choco Bridge not found! Cannot root system tools.", "CRITICAL")
                return False
        except Exception as e:
            self.log(f"System Tools Rooting failed: {e}", "ERROR")
            return False

    def root_all(self):
        """Run the full system rooting sequence."""
        self.log("Starting Full System Rooting Sequence...", "START")

        py_ok = self.root_python_env()
        sys_ok = self.root_system_tools()

        if py_ok and sys_ok:
            self.log("ALL SYSTEMS ROOTED. SARA-INFINITY IS READY FOR LAUNCH.", "ABSOLUTE-SUCCESS")
        else:
            self.log("Rooting completed with some errors. Check logs.", "WARNING")

if __name__ == "__main__":
    installer = InstallToolsRoot()
    installer.root_all()