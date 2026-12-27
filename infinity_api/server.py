# ---------------------------------------------------------------------------
# File        : infinity_api/server.py
# Description : SARA-INFINITY Flask web server (port 80) with auto IP detect
# Created     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# Updated     : 2026-09-22 02:05 UTC+7 | 2026-09-21 14:05 UTC-5
# ---------------------------------------------------------------------------
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import os
import socket
import subprocess
import json
import sys

app = Flask(__name__)
CORS(app)

PROJECT_ROOT = "C:\\Users\\User\\airflow_migration_project"
sys.path.insert(0, PROJECT_ROOT)
PAGES_FOLDER = os.path.join(PROJECT_ROOT, "pages")
WORKFLOW_FOLDER = os.path.join(PAGES_FOLDER, "workflowder")
UPLOAD_FOLDER = os.path.join(PROJECT_ROOT, "uploads")
MEMORY_FILE = os.path.join(PROJECT_ROOT, "sara_memory.json")
BOT_FOLDER = os.path.join(PROJECT_ROOT, "bot_vscode_sim")
WORKSPACE = os.path.join(BOT_FOLDER, "workspace")
AI_ENGINE = os.path.join(BOT_FOLDER, "ai_process.py")

os.makedirs(PAGES_FOLDER, exist_ok=True)
os.makedirs(WORKFLOW_FOLDER, exist_ok=True)
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(WORKSPACE, exist_ok=True)


def get_local_ip():
    """Detect the current LAN IPv4 automatically."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def get_memory():
    if os.path.exists(MEMORY_FILE):
        try:
            with open(MEMORY_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}
    return {}


@app.route("/")
def index():
    return send_from_directory(os.path.join(PROJECT_ROOT, "infinity_api"), "dashboard.html")


@app.route("/pages/<path:path>")
def serve_pages(path):
    return send_from_directory(PAGES_FOLDER, path)


@app.route("/workflowder/<path:path>")
def serve_workflow(path):
    return send_from_directory(WORKFLOW_FOLDER, path)


@app.route("/upload", methods=["POST"])
def upload_file():
    if "files" not in request.files:
        return jsonify({"error": "No files part"}), 400
    files = request.files.getlist("files")
    uploaded_paths = []
    for file in files:
        file_path = os.path.join(UPLOAD_FOLDER, file.filename)
        file.save(file_path)
        uploaded_paths.append(file_path)
    return jsonify({"message": "Files uploaded successfully", "paths": uploaded_paths})


@app.route("/execute", methods=["POST"])
def execute():
    data = request.json
    cmd_type = data.get("type")
    if cmd_type == "start":
        subprocess.Popen(["python", os.path.join(PROJECT_ROOT, "infinity_orchestrator.py")])
        return jsonify({"status": "Started", "message": "Infinity Orchestrator is running in background"})
    elif cmd_type == "status":
        return jsonify({"status": "Online", "details": "All systems operational"})
    return jsonify({"error": "Unknown command"}), 400


@app.route("/chat", methods=["POST"])
def chat():
    data = request.json
    user_msg = data.get("message", "")
    responses = {
        "hello": "Hello my dear! Sara SARA-SQL is ready for your command. ☕️",
        "what can you do": "Sara can handle SQL queries, analyze files in uploads, and control the Infinity Core!",
        "who is sara": "Sara is your personal AI assistant for the Airflow Migration project.",
    }
    for key, reply in responses.items():
        if key in user_msg.lower():
            return jsonify({"response": reply})
    return jsonify({"response": "Sara received your message: " + user_msg + " processing in SQL mode... ☕️"})


@app.route("/memory", methods=["GET"])
def get_memory_data():
    return jsonify(get_memory())


@app.route("/skills", methods=["GET"])
def get_skills():
    return jsonify({
        "skills": ["Migration", "Memory", "File Scanning", "Auto-Backup", "Schema Validation"],
        "apis": ["/upload", "/execute", "/status"],
        "version": "3.0 Infinity",
    })


def _walk(rel_dir, acc):
    base = os.path.join(WORKSPACE, rel_dir)
    if not os.path.isdir(base):
        return
    for entry in sorted(os.listdir(base)):
        if entry in (".git", "node_modules", "__pycache__", ".venv"):
            continue
        full = os.path.join(base, entry)
        rel = os.path.join(rel_dir, entry)
        if os.path.isdir(full):
            _walk(rel, acc)
        else:
            acc.append(rel.replace(os.sep, "/"))


def _safe(rel):
    abs_path = os.path.realpath(os.path.join(WORKSPACE, rel))
    if not abs_path.startswith(os.path.realpath(WORKSPACE)):
        raise ValueError("Path traversal blocked")
    return abs_path


@app.route("/bot-vscode")
def bot_index():
    return send_from_directory(BOT_FOLDER, "index.html")


@app.route("/bot-vscode/<path:filename>")
def bot_static(filename):
    if filename in ("list", "read", "save", "extract", "sync", "process", "ai_process.py"):
        return jsonify({"error": "Not a static asset"}), 404
    return send_from_directory(BOT_FOLDER, filename)


@app.route("/bot-vscode/list")
def bot_list():
    files = []
    _walk("", files)
    return jsonify({"files": files, "count": len(files)})


@app.route("/bot-vscode/read")
def bot_read():
    rel = request.args.get("path", "")
    try:
        abs_path = _safe(rel)
        if not os.path.isfile(abs_path):
            return jsonify({"error": "File not found"}), 404
        with open(abs_path, "r", encoding="utf-8", errors="ignore") as f:
            content = f.read()
        return jsonify({"path": rel, "content": content, "lines": content.count("\n") + 1})
    except ValueError as e:
        return jsonify({"error": str(e)}), 400


@app.route("/bot-vscode/process", methods=["POST"])
def bot_process():
    data = request.json or {}
    rel = (data.get("path") or "").lstrip("/\\")
    content = data.get("content", "")
    try:
        abs_path = _safe(rel)
        os.makedirs(os.path.dirname(abs_path), exist_ok=True)
        with open(abs_path, "w", encoding="utf-8") as f:
            f.write(content)
        result = subprocess.run(
            [os.path.join(PROJECT_ROOT, ".venv", "Scripts", "python.exe"), AI_ENGINE, abs_path],
            capture_output=True, text=True, timeout=120)
        report = json.loads(result.stdout) if result.stdout.strip() else {"status": "ERROR", "error": result.stderr[-1000:]}
        return jsonify({"path": rel, "report": report})
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# --- SARA-BOT SIDEKICK : Message Dataflow API ---
from message_flow import MessageFlow


@app.route("/botsend", methods=["POST"])
def bot_send():
    data = request.json or {}
    text = (data.get("message") or "").strip()
    if not text:
        return jsonify({"error": "empty message"}), 400
    user = data.get("user", "sidekick")
    flow = MessageFlow()
    return jsonify(flow.process(text, user))


@app.route("/botflow")
def bot_flow():
    flow = MessageFlow()
    limit = int(request.args.get("limit", 50))
    return jsonify({"stats": flow.stats(), "history": flow.history(limit)})


if __name__ == "__main__":
    print("🚀 Infinity Localhost Server v3.0 starting at http://0.0.0.0:80")
    print("💖 Exclusive Access enabled for: http://" + get_local_ip())
    app.run(host="0.0.0.0", port=80, debug=True)