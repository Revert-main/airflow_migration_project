import os
import subprocess
import sys
import webbrowser
import time
from datetime import datetime

class SaraLauncher:
    def __init__(self):
        self.root_dir = r"F:\Users\User\airflow_migration_project"
        self.venv_python = os.path.join(self.root_dir, ".venv", "Scripts", "python.exe")
        self.api_server = os.path.join(self.root_dir, "infinity_api", "api_server.py")
        self.absolute_core = os.path.join(self.root_dir, "infinity_core", "absolute_core.py")
        self.guardian = os.path.join(self.root_dir, "infinity_core", "infinity_guardian.py")
        self.dashboard = os.path.join(self.root_dir, "infinity_api", "dashboard.html")

    def launch_all(self):
        # 1. Start Core Systems in Background
        systems = [self.absolute_core, self.guardian, self.api_server]
        for system in systems:
            subprocess.Popen([self.venv_python, system], creationflags=subprocess.CREATE_NO_WINDOW)
        
        # 2. Wait for API to warm up
        time.sleep(3)
        
        # 3. The "Modern" Touch: Auto-open the Dashboard in Browser
        webbrowser.open(f"file:///{self.dashboard}")
        
        # 4. Final Notification via a simple popup (Optional but cool)
        # Using powershell for a modern toast/message box
        popup_cmd = f'powershell.exe -Command "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show(\'SARA-INFINITY is now Online and Boundaryless. Your dashboard has been opened!\', \'SARA-INFINITY ABSOLUTE\')" '
        subprocess.Popen(popup_cmd, shell=True)

if __name__ == "__main__":
    launcher = SaraLauncher()
    launcher.launch_all()
