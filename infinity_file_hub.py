# ---------------------------------------------------------------------------
# File        : infinity_file_hub.py
# Description : Indexed file scanner & search hub for media/document types
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
import os
import json
from pathlib import Path

class InfinityFileHub:
    def __init__(self, root_dir="F:\\Users\\User"):
        self.root_dir = root_dir
        self.index_file = os.path.join("F:\\Users\\User\\airflow_migration_project", "file_index.json")
        self.file_types = {
            "images": [".jpg", ".jpeg", ".png", ".gif", ".bmp", ".webp"],
            "audio": [".mp3", ".wav", ".flac", ".m4a", ".ogg"],
            "video": [".mp4", ".mkv", ".avi", ".mov", ".wmv"],
            "docs": [".pdf", ".docx", ".txt", ".xlsx", ".pptx", ".json", ".csv"]
        }
        self.index = self.load_index()

    def load_index(self):
        if os.path.exists(self.index_file):
            try:
                with open(self.index_file, 'r', encoding='utf-8') as f:
                    return json.load(f)
            except:
                return {}
        return {}

    def save_index(self):
        with open(self.index_file, 'w', encoding='utf-8') as f:
            json.dump(self.index, f, ensure_ascii=False, indent=4)

    def scan_pc(self, target_path=None):
        """Scan the machine for files by configured type categories."""
        path_to_scan = target_path if target_path else self.root_dir
        found_files = {k: [] for k in self.file_types.keys()}

        print(f"🔍 Sara is scanning: {path_to_scan} ... Please wait.")

        try:
            for root, dirs, files in os.walk(path_to_scan):
                # Skip system folders for speed and safety
                if any(x in root for x in ["Windows", "AppData", "Program Files", "$Recycle.Bin"]):
                    continue

                for file in files:
                    ext = os.path.splitext(file)[1].lower()
                    full_path = os.path.join(root, file)

                    for category, extensions in self.file_types.items():
                        if ext in extensions:
                            found_files[category].append(full_path)
                            self.index[full_path] = {"category": category, "name": file}

            self.save_index()
            return found_files
        except Exception as e:
            return {"error": str(e)}

    def search_file(self, keyword):
        """Search the index for files matching a keyword."""
        results = []
        for path, info in self.index.items():
            if keyword.lower() in info["name"].lower() or keyword.lower() in path.lower():
                results.append(path)
        return results

    def get_files_by_type(self, category):
        """Return the indexed file list for a category."""
        if category not in self.file_types:
            return []
        return [path for path, info in self.index.items() if info["category"] == category]

# Example usage for testing
if __name__ == "__main__":
    hub = InfinityFileHub()
    results = hub.scan_pc("F:\\Users\\User\\airflow_migration_project")
    print(f"Scan Complete! Found: {sum(len(v) for v in results.values())} files.")