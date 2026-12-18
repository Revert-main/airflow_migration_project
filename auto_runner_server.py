import csv
import html
import io
import os
import subprocess
import sys
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import BackgroundTasks, FastAPI, Query
from fastapi.responses import HTMLResponse, JSONResponse
import uvicorn

app = FastAPI(title="Airflow Migration Control Panel")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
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

# Known ports and their service metadata. start_cmd/stop_cmd are optional;
# stop falls back to taskkill on the owning PID when no stop_cmd is given.
PORT_SERVICES: Dict[int, Dict[str, Any]] = {
    80: {"name": "portal", "kind": "api", "source": "chocolate_server", "start_cmd": ["cmd", "/c", "schtasks /End /TN choco-restart && schtasks /Run /TN choco-restart"]},
    139: {"name": "smb", "kind": "infra", "source": "samba"},
    4196: {"name": "portal-proxy-relay", "kind": "api", "source": "portal_proxy.py"},
    5433: {"name": "postgres", "kind": "infra", "source": "postgres"},
    6379: {"name": "redis", "kind": "infra", "source": "redis"},
    8000: {"name": "control-panel", "kind": "api", "source": "auto_runner_server.py", "start_cmd": [sys.executable, os.path.join(BASE_DIR, "auto_runner_server.py")]},
    8081: {"name": "portal-proxy", "kind": "api", "source": "portal_proxy.py"},
    8082: {"name": "portal-proxy", "kind": "api", "source": "portal_proxy.py"},
    8090: {"name": "code-relay", "kind": "api", "source": "code_server_8095_relay.py"},
    8091: {"name": "airflow-api", "kind": "api", "source": "airflow api-server", "start_cmd": ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", os.path.join(BASE_DIR, "start_airflow.ps1")]},
    8092: {"name": "localsync", "kind": "api", "source": "localsync.py serve"},
    8095: {"name": "code-relay-8095", "kind": "api", "source": "code_server_8095_relay.py"},
    8097: {"name": "code-relay-8097", "kind": "api", "source": "code_server_8095_relay.py"},
    8793: {"name": "airflow-serve-logs", "kind": "job", "source": "airflow serve-logs"},
    8794: {"name": "airflow-serve-logs", "kind": "job", "source": "airflow serve-logs"},
}


def write_log(message: str) -> None:
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with open(LOG_FILE, "a", encoding="utf-8") as f:
        f.write(f"[{timestamp}] {message}\n")


def _run(cmd: List[str], timeout: int = 10) -> str:
    try:
        return subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
        ).stdout
    except Exception:
        return ""


def _tasklist_map() -> Dict[int, str]:
    out = _run(["tasklist", "/FO", "CSV", "/NH"])
    mapping: Dict[int, str] = {}
    for row in csv.reader(io.StringIO(out)):
        if len(row) >= 2:
            try:
                mapping[int(row[1])] = row[0]
            except (ValueError, IndexError):
                continue
    return mapping


def _split_addr(addr: str) -> tuple[str, Optional[int]]:
    host, sep, port = addr.rpartition(":")
    if not sep:
        return addr, None
    try:
        return host, int(port)
    except ValueError:
        return addr, None


def _netstat_rows() -> List[Dict[str, Any]]:
    out = _run(["netstat", "-ano"])
    rows: List[Dict[str, Any]] = []
    for line in out.splitlines():
        parts = line.split()
        if len(parts) < 5:
            continue
        proto, local_addr, remote_addr, state, pid = parts[:5]
        if proto.upper() not in ("TCP", "TCPV6"):
            continue
        if state.upper() != "LISTENING":
            continue
        try:
            pid_i = int(pid)
        except ValueError:
            continue
        local_host, local_port = _split_addr(local_addr)
        remote_host, _ = _split_addr(remote_addr)
        if local_port is None:
            continue
        rows.append({
            "port": local_port,
            "local_ip": local_host,
            "local_addr": local_addr,
            "remote_ip": remote_host,
            "state": state,
            "pid": pid_i,
        })
    return rows


def _group_key(row: Dict[str, Any], process: str) -> str:
    svc = PORT_SERVICES.get(row["port"])
    if svc:
        return str(svc.get("source") or svc.get("name") or process).lower()
    return f"__single__:{row['port']}"


def scan_ports() -> Dict[str, Any]:
    tasks = _tasklist_map()
    raw = _netstat_rows()
    for row in raw:
        process = tasks.get(row["pid"], "unknown")
        svc = PORT_SERVICES.get(row["port"], {})
        row["process"] = process
        row["service"] = svc.get("name", process)
        row["kind"] = svc.get("kind", "other")
        row["source"] = svc.get("source", "unknown")
        row["startable"] = bool(svc.get("start_cmd"))
        row["stoppable"] = True

    groups: Dict[str, List[int]] = {}
    for row in raw:
        key = _group_key(row, row["process"])
        groups.setdefault(key, []).append(row["port"])

    for row in raw:
        key = _group_key(row, row["process"])
        ports = sorted(set(groups.get(key, [row["port"]])))
        row["multi_ports"] = ports
        row["multi"] = len(ports) > 1
        row["group"] = key

    raw.sort(key=lambda r: (r["kind"], r["port"]))
    return {
        "scan_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "rows": raw,
        "groups": [{"group": k, "ports": sorted(set(v))} for k, v in sorted(groups.items())],
    }


def _filter_rows(data: Dict[str, Any], q: str) -> List[Dict[str, Any]]:
    q = (q or "").strip().lower()
    if not q:
        return data["rows"]
    out = []
    for row in data["rows"]:
        hay = " ".join([
            str(row["port"]),
            row.get("local_ip", ""),
            row.get("remote_ip", ""),
            row.get("process", ""),
            row.get("service", ""),
            row.get("kind", ""),
            row.get("source", ""),
            " ".join(str(p) for p in row.get("multi_ports", [])),
        ]).lower()
        if q in hay:
            out.append(row)
    return out


def _port_pid(port: int) -> Optional[int]:
    for row in _netstat_rows():
        if row["port"] == port:
            return row["pid"]
    return None


def _start_port(port: int) -> Dict[str, Any]:
    svc = PORT_SERVICES.get(port)
    if not svc or not svc.get("start_cmd"):
        return {"ok": False, "error": f"no start command for port {port}"}
    try:
        subprocess.Popen(svc["start_cmd"], cwd=BASE_DIR)
        write_log(f"START PORT {port} ({svc.get('name')})")
        return {"ok": True, "port": port, "service": svc.get("name"), "method": "start_cmd"}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def _stop_port(port: int) -> Dict[str, Any]:
    svc = PORT_SERVICES.get(port)
    if svc and svc.get("stop_cmd"):
        try:
            subprocess.run(svc["stop_cmd"], cwd=BASE_DIR, timeout=15, capture_output=True, text=True)
            write_log(f"STOP PORT {port} ({svc.get('name')}) via stop_cmd")
            return {"ok": True, "port": port, "service": svc.get("name"), "method": "stop_cmd"}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
    pid = _port_pid(port)
    if pid is None:
        return {"ok": False, "error": f"no owner process for port {port}"}
    try:
        subprocess.run(["taskkill", "/PID", str(pid), "/F"], timeout=15, capture_output=True, text=True)
        write_log(f"STOP PORT {port} pid={pid} via taskkill")
        return {"ok": True, "port": port, "pid": pid, "method": "taskkill"}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


@app.get("/health")
@app.get("/healthz")
async def health():
    return {"ok": True, "service": "control-panel", "port": 8000}


@app.get("/", response_class=HTMLResponse)
async def home():
    links = "".join([
        f'<div style="margin: 10px 0;"><a href="/run/{k}" style="display:block; padding:15px; background:#fff; color:#333; text-decoration:none; border:1px solid #ddd; border-radius:10px; font-weight:bold; font-size: 16px;">⚙️ {html.escape(v["name"])}</a></div>'
        for k, v in RUNNERS.items()
    ])
    return f"""
    <html style="background-color: #f4f7f6; font-family: 'Segoe UI', sans-serif;">
        <body style="margin: 0; display: flex; justify-content: center; padding: 40px;">
            <div style="width: 100%; max-width: 700px; background: white; padding: 40px; border-radius: 20px; box-shadow: 0 10px 30px rgba(0,0,0,0.1);">
                <h1 style="color: #2c3e50; text-align: center; margin-bottom: 10px;">🛠️ Airflow Migration Console</h1>
                <p style="text-align: center; color: #7f8c8d; margin-bottom: 30px;">Professional Migration Environment v3.0</p>
                <div style="background: #e8f4fd; padding: 15px; border-radius: 10px; margin-bottom: 30px; border-left: 5px solid #3498db;">
                    <strong style="color: #2c3e50;">System Status:</strong> <span style="color: #27ae60; font-weight: bold;">Active & Ready</span> | <strong style="color: #2c3e50;">Local:</strong> 127.0.0.1:8000
                </div>
                <h3 style="color: #34495e;">ส่วนที่ 1 · ตัวควบคุม port</h3>
                <div style="margin: 10px 0;"><a href="/ports" style="display:block; padding:15px; background:#eaf7ff; color:#111; text-decoration:none; border:1px solid #3498db; border-radius:10px; font-weight:bold; font-size: 16px;">🔌 Port Controller · scan / search / open / close</a></div>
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


@app.get("/ports", response_class=HTMLResponse)
async def ports_page():
    return """
    <html style="background:#f4f7f6; font-family:'Segoe UI',sans-serif;">
    <body style="margin:0; padding:30px;">
      <div style="max-width:1200px;margin:0 auto;background:#fff;border-radius:16px;padding:24px;box-shadow:0 8px 24px rgba(0,0,0,.08);">
        <h1 style="color:#2c3e50;margin:0 0 6px;">🔌 Port Controller</h1>
        <p style="color:#7f8c8d;margin:0 0 16px;">สแกน port · รายละเอียด IP/Process/Source · ค้นหา · เปิด/ปิด</p>
        <div style="display:flex;gap:10px;margin-bottom:16px;flex-wrap:wrap;">
          <input id="q" placeholder="ค้นหา port, IP, process, service, api, job..." style="flex:1;min-width:260px;padding:10px 12px;border:1px solid #ddd;border-radius:8px;font-size:14px;">
          <button onclick="load()" style="padding:10px 18px;background:#3498db;color:#fff;border:0;border-radius:8px;cursor:pointer;">🔄 Scan</button>
          <a href="/" style="padding:10px 18px;background:#34495e;color:#fff;text-decoration:none;border-radius:8px;">← Back</a>
        </div>
        <div id="meta" style="color:#7f8c8d;font-size:13px;margin-bottom:8px;"></div>
        <div style="overflow:auto;">
          <table id="tbl" style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead><tr style="background:#eef3f7;">
              <th style="padding:8px;text-align:left;">Port</th>
              <th style="padding:8px;text-align:left;">Local IP</th>
              <th style="padding:8px;text-align:left;">Remote</th>
              <th style="padding:8px;text-align:left;">Process</th>
              <th style="padding:8px;text-align:left;">Service</th>
              <th style="padding:8px;text-align:left;">Kind</th>
              <th style="padding:8px;text-align:left;">Source</th>
              <th style="padding:8px;text-align:left;">Multi-port</th>
              <th style="padding:8px;text-align:left;">PID</th>
              <th style="padding:8px;text-align:left;">Actions</th>
            </tr></thead>
            <tbody id="rows"></tbody>
          </table>
        </div>
      </div>
      <script>
        const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        async function load() {
          const q = document.getElementById('q').value.trim();
          const r = await fetch('/api/ports?q=' + encodeURIComponent(q));
          const d = await r.json();
          document.getElementById('meta').textContent = 'scan_at=' + d.scan_at + ' · rows=' + d.rows.length + ' · groups=' + d.groups.length;
          const tb = document.getElementById('rows');
          tb.innerHTML = d.rows.map(row => `
            <tr style="border-bottom:1px solid #eee;">
              <td style="padding:8px;font-weight:bold;">${row.port}</td>
              <td style="padding:8px;">${esc(row.local_ip)}</td>
              <td style="padding:8px;">${esc(row.remote_ip)}</td>
              <td style="padding:8px;">${esc(row.process)}</td>
              <td style="padding:8px;">${esc(row.service)}</td>
              <td style="padding:8px;"><span style="padding:2px 6px;border-radius:4px;background:${row.kind==='api'?'#e8f4fd':row.kind==='job'?'#eafaf1':'#f4f4f4'};">${esc(row.kind)}</span></td>
              <td style="padding:8px;">${esc(row.source)}</td>
              <td style="padding:8px;">${row.multi ? esc(row.multi_ports.join(', ')) : 'single'}</td>
              <td style="padding:8px;">${row.pid}</td>
              <td style="padding:8px;white-space:nowrap;">
                ${row.startable ? `<button onclick="act(${row.port},'start')" style="padding:4px 8px;background:#27ae60;color:#fff;border:0;border-radius:5px;cursor:pointer;">เปิด</button>` : ''}
                <button onclick="act(${row.port},'stop')" style="padding:4px 8px;background:#c0392b;color:#fff;border:0;border-radius:5px;cursor:pointer;">ปิด</button>
              </td>
            </tr>`).join('');
        }
        async function act(port, action) {
          if (action === 'stop' && !confirm('ปิด port ' + port + ' ?')) return;
          const r = await fetch('/api/port/' + port + '/' + action, {method:'POST'});
          const d = await r.json();
          alert(JSON.stringify(d, null, 2));
          load();
        }
        document.getElementById('q').addEventListener('keydown', e => { if (e.key === 'Enter') load(); });
        load();
      </script>
    </body>
    </html>
    """


@app.get("/api/ports")
async def api_ports(q: str = Query(default="")):
    data = scan_ports()
    data["rows"] = _filter_rows(data, q)
    return JSONResponse(content=data)


@app.post("/api/port/{port}/start")
async def api_port_start(port: int, background_tasks: BackgroundTasks):
    svc = PORT_SERVICES.get(port)
    if not svc or not svc.get("start_cmd"):
        return JSONResponse(status_code=400, content={"ok": False, "error": f"no start command for port {port}"})
    background_tasks.add_task(_start_port, port)
    return {"ok": True, "port": port, "service": svc.get("name"), "queued": True}


@app.post("/api/port/{port}/stop")
async def api_port_stop(port: int, background_tasks: BackgroundTasks):
    background_tasks.add_task(_stop_port, port)
    return {"ok": True, "port": port, "queued": True}


@app.get("/run/{tool_id}")
async def run_tool(tool_id: str, background_tasks: BackgroundTasks):
    if tool_id not in RUNNERS:
        return {"error": "Tool not found"}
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
            return HTMLResponse(content=f"<body style='background:#1e1e1e; color:#d4d4d4; font-family:monospace; padding:20px;'><pre>{html.escape(f.read())}</pre><br><a href='/' style='color:#3498db;'>← Back</a></body>")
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
