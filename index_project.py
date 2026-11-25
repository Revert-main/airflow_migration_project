import os
import json

def index_project():
    root = r"F:\Users\User\airflow_migration_project"
    project_data = {"files": [], "structure": {}}
    
    for dirpath, dirnames, filenames in os.walk(root):
        if ".venv" in dirpath or ".git" in dirpath: continue
        for file in filenames:
            full_path = os.path.join(dirpath, file)
            project_data["files"].append(full_path)
            
    with open(os.path.join(root, "project_index.json"), "w", encoding="utf-8") as f:
        json.dump(project_data, f, indent=4)
    print("Project indexed successfully.")

if __name__ == "__main__":
    index_project()
