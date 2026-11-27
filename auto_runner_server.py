import os
import sys
import subprocess
from datetime import datetime
from fastapi import FastAPI, BackgroundTasks
from fastapi.responses import HTMLResponse
import uvicorn

app = FastAPI()

BASE_DIR = r"F:\Users\User\airflow_migration_project"
LOG_FILE = os.path.join(BASE_DIR, "new_data_log.txt")
PLAN_FILE = os.path.join(BASE_DIR, "MIGRATION_PLAN.md")
DAGS_DIR = os.path.join(BASE_DIR, "dags")

RUNNERS = {
    "scanner": {"name": "Full Project Scan", "cmd": [sys.executable, os.path.join(BASE_DIR, "airflow_migration_scanner.py"), DAGS_DIR]},
    "expert_refactor": {"name": "Expert Refactor (REAL)", "cmd": [sys.executable, os.path.join(BASE_DIR, "expert_refactor_tool.py")]},
    "background": {"name": "Background Runner", "cmd": [sys.executable, os.path.join(BASE_DIR, "run_migration_bg.py")]},
    "dependency": {"name": "Update Dependencies", "cmd": [sys.executable, "-m", "pip", "install", "-e", BASE_DIR]},
    "airflow": {"name": "Start Airflow (api+scheduler+dag-processor)", "cmd": ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", os.path.join(BASE_DIR, "start_airflow.ps1")]}
}

def write_log(message):
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with open(LOG_FILE, "a", encoding="utf-8") as f:
        f.write(f"[{timestamp}] {message}\n")

@app.get("/health")
@app.get("/healthz")
async def health():
    """The monitor probes /health; the app only had /, so every probe was a 404."""
    return {"ok": True, "service": "control-panel", "port": 8000}

@app.get("/", response_class=HTMLResponse)
async def home():
    links = "".join([f'<div style="margin: 10px 0;"><a href="/run/{k}" style="display:block; padding:15px; background:#fff; color:#333; text-decoration:none; border:1px solid #ddd; border-radius:10px; font-weight:bold; font-size: 16px;">⚙️ {v["name"]}</a></div>' for k, v in RUNNERS.items()])
    return f"""
    <html style="background-color: #f4f7f6; font-family: 'Segoe UI', sans-serif;">
        <body style="margin: 0; display: flex; justify-content: center; padding: 40px;">
            <div style="width: 100%; max-width: 700px; background: white; padding: 40px; border-radius: 20px; box-shadow: 0 10px 30px rgba(0,0,0,0.1);">
                <h1 style="color: #2c3e50; text-align: center; margin-bottom: 10px;">🛠️ Airflow Migration Console</h1>
                <p style="text-align: center; color: #7f8c8d; margin-bottom: 30px;">Professional Migration Environment v2.2</p>
                
                <div style="background: #e8f4fd; padding: 15px; border-radius: 10px; margin-bottom: 30px; border-left: 5px solid #3498db;">
                    <strong style="color: #2c3e50;">System Status:</strong> <span style="color: #27ae60; font-weight: bold;">Active & Ready</span> | <strong style="color: #2c3e50;">Local:</strong> 127.0.0.1:8000
                </div>
                
                <h3 style="color: #34495e;">Operations:</h3>
                {links}
                
                <div style="margin-top: 40px; display: flex; gap: 15px; justify-content: center; flex-wrap: wrap;">
                    <a href="/logs" style="padding: 10px 20px; background: #34495e; color: white; text-decoration: none; border-radius: 8px;">📄 View Logs</a>
                    <a href="/plan" style="padding: 10px 20px; background: #3498db; color: white; text-decoration: none; border-radius: 8px;">📋 Roadmap</a>
                    <a href="http://127.0.0.1:8081/" target="_blank" style="padding: 10px 20px; background: #017cee; color: white; text-decoration: none; border-radius: 8px;">✈️ Airflow UI :8081</a>
                    <a href="http://127.0.0.1/" target="_blank" style="padding: 10px 20px; background: #111; color: white; text-decoration: none; border-radius: 8px;">🌐 Portal :80</a>
                </div>
            </div>
        </body>
    </html>
    """

@app.get("/run/{tool_id}")
async def run_tool(tool_id: str, background_tasks: BackgroundTasks):
    if tool_id not in RUNNERS: return {"error": "Tool not found"}
    tool = RUNNERS[tool_id]
    write_log(f"EXECUTING: {tool['name']}")
    background_tasks.add_task(execute_tool, tool["cmd"], tool["name"])
    return {"message": f"Launched {tool['name']}. Please click 'View Logs' to see the actual results."}

def execute_tool(cmd, name):
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")
        write_log(f"DONE [{name}]\nSTDOUT: {result.stdout}\nSTDERR: {result.stderr}")
    except Exception as e:
        write_log(f"CRITICAL ERROR [{name}]: {str(e)}")

@app.get("/logs")
async def view_logs():
    if os.path.exists(LOG_FILE):
        with open(LOG_FILE, "r", encoding="utf-8") as f:
            return HTMLResponse(content=f"<body style='background:#1e1e1e; color:#d4d4d4; font-family:monospace; padding:20px;'><pre>{f.read()}</pre><br><a href='/' style='color:#3498db;'>← Back</a></body>")
    return {"content": "No logs found."}

@app.get("/plan")
async def view_plan():
    if os.path.exists(PLAN_FILE):
        with open(PLAN_FILE, "r", encoding="utf-8") as f:
            content = f.read().replace("# ", "<h1 style='color:#2c3e50;'>").replace("## ", "<h2 style='color:#34495e;'>").replace("- [ ]", "<li>⬜").replace("- [x]", "<li>✅").replace("\n", "<br>")
            return HTMLResponse(content=f"<body style='font-family:Arial; padding:40px; background:#f9f9f9;'><h1>Project Roadmap</h1>{content}<br><a href='/' style='color:#3498db;'>← Back</a></body>")
    return {"error": "Plan not found."}

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
