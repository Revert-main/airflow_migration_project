import os
import json
import shutil
from datetime import datetime

class InfinityBackup:
    def __init__(self):
        self.root_dir = r"C:\Users\User\airflow_migration_project"
        self.backup_dir = os.path.join(self.root_dir, "infinity_backup")
        self.critical_files = [
            os.path.join(self.root_dir, "infinity_memory", "infinity_memory.json"),
            os.path.join(self.root_dir, "ROOT_MAP.md"),
            os.path.join(self.root_dir, "infinity_core", "infinity_manifest.json"),
            os.path.join(self.root_dir, "infinity_blueprint", "system_blueprint.json")
        ]

    def create_snapshot(self):
        """Creates a timestamped backup of all critical system state files"""
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        snapshot_folder = os.path.join(self.backup_dir, f"snapshot_{timestamp}")
        
        try:
            os.makedirs(snapshot_folder, exist_ok=True)
            for file_path in self.critical_files:
                if os.path.exists(file_path):
                    filename = os.path.basename(file_path)
                    shutil.copy2(file_path, os.path.join(snapshot_folder, filename))
            
            # Log the backup event
            log_path = os.path.join(self.backup_dir, "backup_log.txt")
            with open(log_path, "a", encoding="utf-8") as f:
                f.write(f"[{datetime.now()}] Snapshot created: {snapshot_folder}\n")
            
            return True, snapshot_folder
        except Exception as e:
            return False, str(e)

    def restore_latest(self):
        """Restores the most recent valid snapshot"""
        try:
            snapshots = sorted([d for d in os.listdir(self.backup_dir) if d.startswith("snapshot_")])
            if not snapshots:
                return False, "No backups found"
            
            latest_snapshot = os.path.join(self.backup_dir, snapshots[-1])
            for file_name in os.listdir(latest_snapshot):
                # Determine original destination based on filename
                dest_path = ""
                if "infinity_memory.json" in file_name:
                    dest_path = os.path.join(self.root_dir, "infinity_memory", "infinity_memory.json")
                elif "ROOT_MAP.md" in file_name:
                    dest_path = os.path.join(self.root_dir, "ROOT_MAP.md")
                elif "infinity_manifest.json" in file_name:
                    dest_path = os.path.join(self.root_dir, "infinity_core", "infinity_manifest.json")
                elif "system_blueprint.json" in file_name:
                    dest_path = os.path.join(self.root_dir, "infinity_blueprint", "system_blueprint.json")
                
                if dest_path:
                    shutil.copy2(os.path.join(latest_snapshot, file_name), dest_path)
            
            return True, "Restored from " + snapshots[-1]
        except Exception as e:
            return False, str(e)

if __name__ == "__main__":
    backup = InfinityBackup()
    success, result = backup.create_snapshot()
    if success:
        print(f"Backup successful: {result}")
    else:
        print(f"Backup failed: {result}")
