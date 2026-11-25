# ---------------------------------------------------------------------------
# File        : infinity_core/github_bridge.py
# Description : GitHub/OneDrive <-> SARA-INFINITY bridge (scan, link, sync)
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
import os
import json
import subprocess
from timesteam.timestamp_generator import get_timestamp

class GithubInfinityBridge:
    def __init__(self):
        self.root_dir = r"F:\Users\User\airflow_migration_project"
        self.github_dir = r"F:\Users\User\OneDrive\เอกสาร(1)\GitHub"
        self.registry_path = os.path.join(self.root_dir, "infinity_core", "github_link_registry.json")
        self.bridge_log = os.path.join(self.root_dir, "infinity_memory", "github_bridge_ledger.json")

    def log_event(self, action, status, details):
        """Append an event to the GitHub bridge ledger."""
        timestamp = get_timestamp()
        entry = {
            "timestamp": timestamp,
            "bridge": "GitHub-OneDrive",
            "action": action,
            "status": status,
            "details": details
        }
        try:
            with open(self.bridge_log, 'a', encoding='utf-8') as f:
                f.write(json.dumps(entry, ensure_ascii=False) + "\n")
        except Exception as e:
            print(f"GitHub Bridge Log Error: {e}")

    def scan_and_link(self):
        """Scan the GitHub folder and auto-link projects into the registry."""
        self.log_event("SCAN_START", "INFO", "Initiating deep scan of GitHub directory")

        if not os.path.exists(self.github_dir):
            self.log_event("SCAN_ERROR", "CRITICAL", f"GitHub directory not found: {self.github_dir}")
            return

        links = {}
        try:
            for item in os.listdir(self.github_dir):
                full_path = os.path.join(self.github_dir, item)
                if os.path.isdir(full_path):
                    # Categorize each project by its name hints
                    category = "general"
                    if "cli" in item.lower(): category = "tooling"
                    elif "javascript" in item.lower() or "js" in item.lower(): category = "frontend"
                    elif "python" in item.lower() or "py" in item.lower(): category = "backend"

                    links[item] = {
                        "path": full_path,
                        "category": category,
                        "linked_at": get_timestamp()
                    }

            with open(self.registry_path, 'w', encoding='utf-8') as f:
                json.dump(links, f, indent=4, ensure_ascii=False)

            self.log_event("SCAN_COMPLETE", "SUCCESS", f"Linked {len(links)} projects from GitHub")
            return links
        except Exception as e:
            self.log_event("SCAN_EXCEPTION", "ERROR", str(e))
            return None

    def sync_files(self, project_name, target_folder):
        """Sync the required files from a GitHub project into SARA-INFINITY."""
        try:
            project_path = os.path.join(self.github_dir, project_name)
            if not os.path.exists(project_path): return False

            self.log_event("FILE_SYNC", "INFO", f"Syncing {project_name} to {target_folder}")
            # In a real deployment, use shutil.copytree or symlinks here
            return True
        except Exception as e:
            self.log_event("SYNC_ERROR", "ERROR", str(e))
            return False

if __name__ == "__main__":
    bridge = GithubInfinityBridge()
    bridge.scan_and_link()