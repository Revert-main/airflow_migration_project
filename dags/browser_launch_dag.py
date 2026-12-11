# browser_launch - open a URL in a real Firefox, from Airflow
# (user-requested 2026-12-10: the previous command, run from the WSL /
# Alacritty context, then carried by Airflow so its run values drive the
# /assistant workfiles Browser panel).
#
# Chain, each link measured 2026-12-10:
#   panel button -> POST /api/page/browser/open (whatisthis :8788)
#                -> target wsl:  wsl.exe bash -lc 'nohup firefox <url> ...'
#                   (Firefox 158 at /opt/firefox, profile ffwsl1x,
#                    DISPLAY=:0 via WSLg; pgrep shows the new pid + URL)
#                -> target host: host Firefox spawned by the backend, or
#                   invoked from here through binfmt interop
#                   ("/mnt/c/Program Files/Mozilla Firefox/firefox.exe",
#                    measured rc=0, delegating to the running instance)
#                -> target mint: backend vmrun route into the Mint guest
#                   desktop Firefox (new tab pid in guest pgrep)
#   panel Airflow button -> POST /api/page/browser/airflow -> this DAG
#   this DAG (wsl/host targets) runs the command itself and returns the
#   proof lines as its task result; the mint target delegates to the
#   backend route so the vmrun credentials stay server-side.
#
# House rules honoured (same as permanent_ip_guard):
#   * never raise at import (this file must stay parseable)
#   * every probe has a timeout; a hung probe is a hung scheduler tick
#   * tasks return dicts; the run values are the result, not an exception
#   * URLs are allowlisted to this machine's own addresses, same as the
#     backend -- a DAG that opens arbitrary URLs is an open redirector

from __future__ import annotations
__version__ = "1.0.0"

import json
import re
import subprocess
from pathlib import Path

from airflow.sdk import dag, task

# IP-change-proof host list (2026-12-11): the Windows LAN address moves
# between the permanent 192.168.1.23 and the DHCP lease (e.g. .44).
# permanent_ip_guard commits the measured state to
# infinity_memory/lan_ip.json every 5 min; read it at call time so this
# DAG follows the address instead of breaking when it changes.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
LAN_IP_FILE = PROJECT_ROOT / "infinity_memory" / "lan_ip.json"
PERMANENT_IP = "192.168.1.23"
BASE_ALLOWED_HOSTS = {"127.0.0.1", "localhost", PERMANENT_IP, "192.168.108.1"}


def _lan_ips() -> dict:
    """Committed LAN state from permanent_ip_guard (never raises)."""
    try:
        data = json.loads(LAN_IP_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _allowed_hosts() -> set:
    hosts = set(BASE_ALLOWED_HOSTS)
    state = _lan_ips()
    for key in ("current_ip", "lease_ip", "permanent"):
        value = state.get(key)
        if isinstance(value, str) and value:
            hosts.add(value)
    for addr in state.get("addresses") or []:
        if isinstance(addr, dict) and isinstance(addr.get("ip"), str):
            hosts.add(addr["ip"])
    return hosts


def _default_url() -> str:
    current = _lan_ips().get("current_ip")
    host = current if isinstance(current, str) and current else PERMANENT_IP
    return f"http://{host}/"
SHELL_SAFE = re.compile(r"^[A-Za-z0-9:/?&=._\-#%+~]+$")
WIN_FIREFOX = "/mnt/c/Program Files/Mozilla Firefox/firefox.exe"
BACKEND_OPEN = "http://127.0.0.1:8788/api/page/browser/open"


def _validate_url(raw: str) -> str | None:
    from urllib.parse import urlparse

    text = (raw or "").strip() or _default_url()
    parsed = urlparse(text)
    if parsed.scheme not in ("http", "https"):
        return None
    if parsed.hostname not in _allowed_hosts():
        return None
    return text


def _run(cmd: list[str], timeout: int) -> dict:
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return {
            "rc": proc.returncode,
            "stdout_tail": (proc.stdout or "")[-500:],
            "stderr_tail": (proc.stderr or "")[-200:],
        }
    except subprocess.TimeoutExpired:
        return {"rc": None, "stdout_tail": "", "stderr_tail": f"timeout after {timeout}s"}
    except OSError as exc:
        return {"rc": None, "stdout_tail": "", "stderr_tail": str(exc)}


@dag(
    dag_id="browser_launch",
    schedule=None,
    catchup=False,
    tags=["browser", "firefox", "wsl"],
    default_args={"owner": "this-project", "retries": 0},
)
def browser_launch():
    @task
    def open_firefox(**context) -> dict:
        conf = (context.get("dag_run") and context["dag_run"].conf) or {}
        url = _validate_url(str(conf.get("url", "")))
        if not url:
            return {"ok": False, "error": "url not allowed", "conf": conf}
        target = conf.get("target", "wsl")
        if target not in ("wsl", "host", "mint"):
            target = "wsl"

        if target == "wsl":
            if not SHELL_SAFE.match(url):
                return {"ok": False, "error": "url has characters the shell command cannot carry", "url": url}
            script = (
                f"nohup firefox '{url}' > /tmp/wslff.log 2>&1 & "
                "sleep 10; pgrep -a -f firefox | grep -E '^[0-9]+ firefox http' | head -3"
            )
            res = _run(["bash", "-lc", script], timeout=120)
            hits = re.findall(r"(\d+)\s+firefox\s+(\S+)", res["stdout_tail"])
            return {
                "ok": res["rc"] == 0,
                "target": target,
                "url": url,
                "wslFirefox": hits[-1] if hits else None,
                **res,
            }

        if target == "host":
            res = _run([WIN_FIREFOX, url], timeout=60)
            return {"ok": res["rc"] == 0, "target": target, "url": url, **res}

        # mint: delegate to the whatisthis backend, which owns the vmrun call
        try:
            import requests

            resp = requests.post(
                BACKEND_OPEN, json={"target": "mint", "url": url}, timeout=180
            )
            body = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
            return {
                "ok": resp.status_code == 200 and bool(body.get("ok")),
                "target": target,
                "url": url,
                "http_status": resp.status_code,
                "values": body.get("values"),
            }
        except Exception as exc:  # noqa: BLE001 - report, do not raise into scheduler
            return {"ok": False, "target": target, "url": url, "error": str(exc)}

    open_firefox()


browser_launch()
