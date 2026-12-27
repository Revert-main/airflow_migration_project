import os
import subprocess
import json
from datetime import datetime

class InfinityExecutor:
    def __init__(self, memory_path=r"C:\Users\User\airflow_migration_project\infinity_system\memory\infinity_memory.json"):
        self.memory_path = memory_path
        os.makedirs(os.path.dirname(self.memory_path), exist_ok=True)

    def log_event(self, skill_name, phase, command, status, result=""):
        """Saves execution result to memory."""
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        event = {
            "timestamp": timestamp,
            "skill": skill_name,
            "phase": phase,
            "command": command,
            "status": status,
            "result": result[:500] + "..." if len(result) > 500 else result
        }
        
        memory = []
        if os.path.exists(self.memory_path):
            try:
                with open(self.memory_path, 'r', encoding='utf-8') as f:
                    memory = json.load(f)
            except:
                memory = []
        
        memory.append(event)
        with open(self.memory_path, 'w', encoding='utf-8') as f:
            json.dump(memory, f, indent=4, ensure_ascii=False)
        
        print(f"[{timestamp}] [{status}] {phase} -> {command}")

    def execute(self, skill_name, phase_title, command):
        """
        Executes a command. If it's a gcloud or bash command, it runs via shell.
        """
        try:
            # Simple check to see if it's a shell command or needs specific handler
            # We use shell=True for flexibility with gcloud/powershell
            result = subprocess.run(
                command, 
                shell=True, 
                capture_output=True, 
                text=True, 
                timeout=300
            )
            
            if result.returncode == 0:
                self.log_event(skill_name, phase_title, command, "SUCCESS", result.stdout)
                return True, result.stdout
            else:
                self.log_event(skill_name, phase_title, command, "FAILED", result.stderr)
                return False, result.stderr
                
        except Exception as e:
            self.log_event(skill_name, phase_title, command, "ERROR", str(e))
            return False, str(e)

if __name__ == "__main__":
    # Test Execution
    exec = InfinityExecutor()
    success, res = exec.execute("test-skill", "Init Phase", "echo Hello Infinity")
    print(f"Success: {success}, Result: {res}")
