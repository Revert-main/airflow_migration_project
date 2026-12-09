# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.249034
"""Developer Tool showcase: environment & code-health diagnostics.

Pure stdlib (+ safe subprocess probes with timeouts). Collects real tool/runtime
versions available to the worker, runs a small AST/compile sanity check over
sample code, and reports results. No destructive actions. Daily 09:00 Bangkok (02:00 UTC); manual Run also available.
"""
from __future__ import annotations
from zoneinfo import ZoneInfo

__version__ = "1.0.0"

import ast
import datetime
BANGKOK = ZoneInfo("Asia/Bangkok")
import json
import platform
import shutil
import subprocess
import sys
import time
from pathlib import Path

from airflow.sdk import dag, task

from tool_lifecycle_support.io_contract import make_output, render_display

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_ROOT / "deploy_out" / "showcase" / "developer_tool"
SLUG = "developer_tool"
TITLE = "Developer Tool"

SAMPLE_CODE = '''
from __future__ import annotations
from zoneinfo import ZoneInfo

def add(a: int, b: int) -> int:
    """Return the sum of two integers."""
    return a + b

VALUE = add(20, 22)
'''

CMDS = [
    ("python", [sys.executable, "--version"]),
    ("git", ["git", "--version"]),
]


def _run(cmd, timeout=5):
    exe = cmd[0]
    if not (Path(exe).exists() if os.path.isabs(exe) else shutil.which(exe)):
        return {"ok": False, "error": "not found", "cmd": cmd}
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        out = (p.stdout or "") + (p.stderr or "")
        return {"ok": p.returncode == 0, "exit": p.returncode, "output": out.strip()[:200], "cmd": cmd}
    except Exception as e:
        return {"ok": False, "error": str(e), "cmd": cmd}


import os  # noqa: E402 (after _run uses os)


@dag(
    dag_id="showcase_developer_tool",
    schedule="0 9 * * *",
    start_date=datetime.datetime(2026, 1, 1, tzinfo=BANGKOK),
    catchup=False,
    max_active_runs=1,
    tags=["showcase", "developer-tool"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md=f"""## showcase_developer_tool
{TITLE} category example. Probes tool/runtime versions (safe, timeout-bounded),
runs an AST/compile sanity check on sample code, and writes a report to
`deploy_out/showcase/{SLUG}/report.json`. No destructive actions, Daily 09:00 Bangkok (02:00 UTC); manual Run also available.
""",
)
def showcase_developer_tool():
    @task
    def probe_environment() -> dict:
        tools = {}
        for name, cmd in CMDS:
            tools[name] = _run(cmd)
        try:
            import airflow
            tools["airflow"] = {"ok": True, "output": getattr(airflow, "__version__", "unknown")}
        except Exception as e:
            tools["airflow"] = {"ok": False, "error": str(e)}
        return {
            "python": sys.version.split()[0],
            "platform": platform.platform(),
            "executable": sys.executable,
            "tools": tools,
        }

    @task
    def check_code() -> dict:
        t0 = time.perf_counter()
        tree = ast.parse(SAMPLE_CODE)
        funcs = [n.name for n in ast.walk(tree) if isinstance(n, ast.FunctionDef)]
        compile(SAMPLE_CODE, "<sample>", "exec")
        ns = {}
        exec(compile(SAMPLE_CODE, "<sample>", "exec"), ns, ns)  # noqa: S102 - controlled constant sample
        val = ns.get("VALUE")
        ok = val == 42 and "add" in funcs
        if not ok:
            raise RuntimeError(f"sample check failed: funcs={funcs} VALUE={val}")
        return {
            "ast_ok": True,
            "compile_ok": True,
            "exec_ok": True,
            "functions_found": funcs,
            "value": val,
            "ms": round((time.perf_counter() - t0) * 1000, 3),
        }

    @task
    def write_report(env: dict, code: dict) -> dict:
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        report = {
            "schema_version": "1.0",
            "category": TITLE,
            "slug": SLUG,
            "dag_id": "showcase_developer_tool",
            "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
            "verdict": "ok",
            "environment": env,
            "code_check": code,
            "tool_version": __version__,
        }
        p = OUT_DIR / "report.json"
        p.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        io = make_output(report.get("dag_id","showcase_developer_tool"), {"verdict": report.get("verdict"), "path": str(p)}, ok=(report.get("verdict")=="ok"), version=__version__, artifacts=[{"path": str(p), "type": "json"}], display_hints={"modes": ["json","text","markdown"]})
        print(render_display(io, "text"))
        print(f"report -> {p}")
        return {"path": str(p), "verdict": "ok"}

    write_report(probe_environment(), check_code())


showcase_developer_tool()



