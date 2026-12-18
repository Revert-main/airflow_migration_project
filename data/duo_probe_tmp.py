"""MCP stdio smoke test for duo server (bytes mode, no codepage decode)."""
import json
import subprocess

PY = r"F:\Python314\python.exe"
SRV = r"C:\duo\mcp\server.py"
CWD = r"C:\duo"

msgs = [
    {"jsonrpc": "2.0", "id": 1, "method": "initialize",
     "params": {"protocolVersion": "2025-06-18", "capabilities": {},
                "clientInfo": {"name": "probe", "version": "1"}}},
    {"jsonrpc": "2.0", "method": "notifications/initialized"},
    {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
]
payload = ("".join(json.dumps(m) + "\n" for m in msgs)).encode("utf-8")

p = subprocess.Popen([PY, "-u", SRV], cwd=CWD,
                     stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                     stderr=subprocess.PIPE)
try:
    out, err = p.communicate(payload, timeout=30)
except subprocess.TimeoutExpired:
    p.kill()
    out, err = p.communicate()

print("rc=", p.returncode)
lines = [l for l in out.decode("utf-8", "replace").splitlines() if l.strip()]
print("stdout_lines=", len(lines))
for l in lines[:2]:
    d = json.loads(l)
    res = d.get("result", {})
    if "tools" in res:
        tools = res["tools"]
        print("TOOLS n=", len(tools))
        for t in tools:
            print("  -", t.get("name"))
    else:
        print("init serverInfo=", res.get("serverInfo"), "caps=", list(res.get("capabilities", {}).keys()))
print("--- stderr ---")
print(err.decode("utf-8", "replace")[:900])

# time: real 2026-12-16T04:04:05.380Z  |  warped 2026-12-16T04:04:28.475Z (+00:00:14.879)  |  5.0x  |  saved 14.879s  |  real 00:00:07.440  |  modelled 00:00:22.319  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
