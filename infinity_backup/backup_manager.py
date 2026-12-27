import os
import json
import shutil
from datetime import datetime, timedelta

# Retention for full snapshots. Each snapshot holds the whole live memory dir
# (~47.8MB measured 2026-12-26), so 7 days ~= 335MB on J: (38.9GB free).
KEEP_DAYS = 7


class InfinityBackup:
    def __init__(self):
        # root_dir stays on C: -- it is the source of truth restore writes back to.
        self.root_dir = r"C:\Users\User\airflow_migration_project"
        # Backups go to a DIFFERENT physical disk than the source (measured 2026-12-26:
        # C: = Disk#0 NVMe, J: = Disk#4 SATA PNY CS900). Same-disk backup does not
        # survive a disk failure. Override with INFINITY_BACKUP_DIR to move it back.
        self.backup_dir = os.environ.get("INFINITY_BACKUP_DIR") or r"J:\infinity_backup"

        # The live memory dir is a junction -> D:\airflow_migration_project\infinity_memory
        # (2155 files / 47.81MB). realpath so the manifest records the real source.
        self.memory_dir = os.path.realpath(os.path.join(self.root_dir, "infinity_memory"))

        # Small state files. NOTE: "infinity_memory/infinity_memory.json" used to be
        # here and does not exist anywhere (measured 2026-12-26) -- it was dropped.
        self.critical_files = [
            os.path.join(self.root_dir, "ROOT_MAP.md"),
            os.path.join(self.root_dir, "infinity_core", "infinity_manifest.json"),
            os.path.join(self.root_dir, "infinity_blueprint", "system_blueprint.json"),
        ]

    @staticmethod
    def _ignore(_dir, names):
        # Lock files change while we copy and hold no state worth restoring.
        return [n for n in names if n.endswith(".lock")]

    def create_snapshot(self):
        """Full snapshot: live infinity_memory dir + critical state files, on J:."""
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        snapshot_folder = os.path.join(self.backup_dir, f"snapshot_{timestamp}")
        manifest = {
            "created_at": datetime.now().isoformat(timespec="seconds"),
            "root_dir": self.root_dir,
            "memory_dir": self.memory_dir,
            "state_files": [],
            "memory": None,
        }

        try:
            os.makedirs(snapshot_folder, exist_ok=True)

            # 1) critical state files, kept flat for backwards compatibility
            for file_path in self.critical_files:
                if os.path.exists(file_path):
                    shutil.copy2(file_path, os.path.join(snapshot_folder, os.path.basename(file_path)))
                    manifest["state_files"].append(file_path)

            # 2) the whole live memory dir
            if os.path.isdir(self.memory_dir):
                dest = os.path.join(snapshot_folder, "infinity_memory")
                if os.path.isdir(dest):
                    shutil.rmtree(dest)
                shutil.copytree(self.memory_dir, dest, ignore=self._ignore)
                files = sum(len(f) for _, _, f in os.walk(dest))
                size = sum(
                    os.path.getsize(os.path.join(r, f))
                    for r, _, fs in os.walk(dest) for f in fs
                )
                manifest["memory"] = {"dest": dest, "files": files, "bytes": size}

            with open(os.path.join(snapshot_folder, "manifest.json"), "w", encoding="utf-8") as f:
                json.dump(manifest, f, indent=2)

            pruned = self._prune()

            log_path = os.path.join(self.backup_dir, "backup_log.txt")
            with open(log_path, "a", encoding="utf-8") as f:
                mem = manifest["memory"]
                f.write(
                    f"[{datetime.now()}] Snapshot created: {snapshot_folder}"
                    f" | memory_files={mem['files'] if mem else 0}"
                    f" | memory_bytes={mem['bytes'] if mem else 0}"
                    f" | state_files={len(manifest['state_files'])}"
                    f" | pruned={pruned}\n"
                )

            return True, snapshot_folder
        except Exception as e:
            return False, str(e)

    def _prune(self):
        """Drop snapshots older than KEEP_DAYS. Never removes the newest one."""
        cutoff = datetime.now() - timedelta(days=KEEP_DAYS)
        removed = 0
        try:
            snaps = sorted(d for d in os.listdir(self.backup_dir) if d.startswith("snapshot_"))
            for name in snaps[:-1]:
                path = os.path.join(self.backup_dir, name)
                try:
                    stamp = datetime.strptime(name[len("snapshot_"):], "%Y%m%d_%H%M%S")
                except ValueError:
                    continue
                if stamp < cutoff:
                    shutil.rmtree(path, ignore_errors=True)
                    removed += 1
        except Exception:
            pass
        return removed

    def restore_latest(self):
        """Restores the most recent snapshot.

        New layout: manifest.json maps sources -> destinations (full memory dir).
        Legacy layout: flat files matched by name.
        """
        try:
            snapshots = sorted(d for d in os.listdir(self.backup_dir) if d.startswith("snapshot_"))
            if not snapshots:
                return False, "No backups found"

            latest = os.path.join(self.backup_dir, snapshots[-1])
            manifest_path = os.path.join(latest, "manifest.json")

            if os.path.exists(manifest_path):
                with open(manifest_path, encoding="utf-8") as f:
                    manifest = json.load(f)
                restored = 0
                for src in manifest.get("state_files", []):
                    name = os.path.basename(src)
                    cand = os.path.join(latest, name)
                    if os.path.exists(cand):
                        os.makedirs(os.path.dirname(src), exist_ok=True)
                        shutil.copy2(cand, src)
                        restored += 1
                mem = manifest.get("memory")
                if mem and os.path.isdir(mem["dest"]):
                    if os.path.isdir(self.memory_dir):
                        shutil.rmtree(self.memory_dir, ignore_errors=True)
                    shutil.copytree(mem["dest"], self.memory_dir)
                    restored += 1
                return True, f"Restored from {snapshots[-1]} ({restored} entries)"

            # legacy flat layout
            for file_name in os.listdir(latest):
                dest_path = ""
                if "ROOT_MAP.md" in file_name:
                    dest_path = os.path.join(self.root_dir, "ROOT_MAP.md")
                elif "infinity_manifest.json" in file_name:
                    dest_path = os.path.join(self.root_dir, "infinity_core", "infinity_manifest.json")
                elif "system_blueprint.json" in file_name:
                    dest_path = os.path.join(self.root_dir, "infinity_blueprint", "system_blueprint.json")
                if dest_path:
                    shutil.copy2(os.path.join(latest, file_name), dest_path)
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
        raise SystemExit(1)
