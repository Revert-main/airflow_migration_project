# Created: 2026-09-21 20:36:45 (UTC+7)
# Purpose: Handle detailed migration logs using JSON files to optimize disk and memory.

import json
import os
from datetime import datetime

class LogManager:
    def __init__(self, logs_dir="migration_logs"):
        self.logs_dir = logs_dir
        if not os.path.exists(self.logs_dir):
            os.makedirs(self.logs_dir)

    def write_log(self, log_id, data):
        """Write detailed log data to a JSON file. Returns the filename as a reference."""
        filename = f"{log_id}.json"
        filepath = os.path.join(self.logs_dir, filename)
        
        log_entry = {
            "timestamp": datetime.now().isoformat(),
            "data": data
        }
        
        with open(filepath, 'w', encoding='utf-8') as f:
            json.dump(log_entry, f, indent=4, ensure_ascii=False)
        
        return filename

    def read_log(self, filename):
        """Read detailed log data using the filename reference."""
        filepath = os.path.join(self.logs_dir, filename)
        if not os.path.exists(filepath):
            return None
            
        with open(filepath, 'r', encoding='utf-8') as f:
            return json.load(f)

    def delete_log(self, filename):
        """Remove log file to free up resources."""
        filepath = os.path.join(self.logs_dir, filename)
        if os.path.exists(filepath):
            os.remove(filepath)
