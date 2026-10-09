from flask import Flask, jsonify, request
import os
import json
from datetime import datetime
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

# Configuration
ROOT_DIR = r"C:\Users\User\airflow_migration_project"
MEMORY_FILE = os.path.join(ROOT_DIR, "infinity_memory", "infinity_memory.json")
ROOT_MAP_FILE = os.path.join(ROOT_DIR, "ROOT_MAP.md")

@app.route('/status', methods=['GET'])
def get_status():
    """Returns the overall system status and latest memory event"""
    try:
        if os.path.exists(MEMORY_FILE):
            with open(MEMORY_FILE, 'r', encoding='utf-8') as f:
                memory = json.load(f)
                latest_event = memory[-1] if memory else {"event": "No memory found"}
        else:
            latest_event = {"event": "Memory file not yet created"}
        
        return jsonify({
            "status": "Online",
            "latest_event": latest_event,
            "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "project_root": ROOT_DIR
        })
    except Exception as e:
        return jsonify({"status": "Error", "error": str(e)}), 500

@app.route('/memory', methods=['GET'])
def get_memory():
    """Returns the full infinity memory log"""
    try:
        if os.path.exists(MEMORY_FILE):
            with open(MEMORY_FILE, 'r', encoding='utf-8') as f:
                return jsonify(json.load(f))
        return jsonify({"error": "Memory file not found"}), 404
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/run-cycle', methods=['POST'])
def trigger_cycle():
    """Triggers the SARA-INFINITY cycle via subprocess"""
    try:
        import subprocess
        venv_python = os.path.join(ROOT_DIR, ".venv", "Scripts", "python.exe")
        sara_script = os.path.join(ROOT_DIR, "sara_infinity.py")
        
        # Run in background
        subprocess.Popen([venv_python, sara_script], shell=True)
        
        return jsonify({"message": "Infinity Cycle triggered successfully in background!"})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

if __name__ == "__main__":
    # Using port 5000 as default
    app.run(host='0.0.0.0', port=5000, debug=True)
