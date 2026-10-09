"""Probe an HTTP endpoint and decide whether it is healthy.

Uses urllib from the standard library on purpose. The Celery worker already has
network access to the Windows host and to WSL's own ports, and adding requests
here would only add an install to keep in step with two Airflow environments.

Distinguishing the two failure modes matters on this box: a connection refused
means nothing is listening, while a timeout or a non-200 means something is
listening but not answering. The system prompt makes the same point about the
portal - a bound socket is not a ready service - so `reachable` and `healthy`
are reported separately rather than collapsed into one flag.
"""

from __future__ import annotations

import socket
import time
import urllib.error
import urllib.request

from infinity_actions.registry import action

# Services the DAGs and the portal depend on, by the ports they answer on.
KNOWN_ENDPOINTS = {
    "portal": "http://127.0.0.1/tools/health",
    "whatisthis": "http://127.0.0.1:8788/assistant",
    "mode_chat": "http://127.0.0.1:8022/api/status",
    "infinity_api": "http://127.0.0.1:5000/status",
    "airflow_api": "http://127.0.0.1:8091/api/v2/monitor/health",
}


def _probe_one(url: str, timeout: int) -> dict:
    started = time.monotonic()
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            body = resp.read(400).decode("utf-8", "replace")
            code = resp.status
    except urllib.error.HTTPError as exc:
        # A response arrived, so the server is up; the status is the problem.
        body = exc.read(400).decode("utf-8", "replace")
        code = exc.code
    except urllib.error.URLError as exc:
        reason = getattr(exc, "reason", exc)
        refused = isinstance(reason, ConnectionRefusedError)
        return {
            "url": url,
            "reachable": False,
            "healthy": False,
            "status_code": None,
            "detail": f"connection refused" if refused else f"unreachable: {reason}",
            "elapsed_ms": round((time.monotonic() - started) * 1000, 1),
        }
    except (TimeoutError, socket.timeout):
        return {
            "url": url,
            "reachable": True,
            "healthy": False,
            "status_code": None,
            "detail": "timeout - listening but not answering within the timeout",
            "elapsed_ms": round((time.monotonic() - started) * 1000, 1),
        }

    return {
        "url": url,
        "reachable": True,
        "healthy": 200 <= code < 300,
        "status_code": code,
        "body_head": body,
        "elapsed_ms": round((time.monotonic() - started) * 1000, 1),
    }


@action("http_check", "Probe one URL, or every known local endpoint.")
def check_http(urls: str | None = None, timeout: int = 8) -> dict:
    """Return per-URL reachability and health.

    urls    - newline- or comma-separated URLs. Defaults to KNOWN_ENDPOINTS.
    timeout - per-URL timeout in seconds.

    Never raises on an unhealthy service: an unhealthy service is the finding,
    not an error in the check. It raises only when the caller passes something
    that cannot be probed at all (an empty url list).
    """
    if urls:
        targets = [u.strip() for part in urls.splitlines() for u in part.split(",") if u.strip()]
    else:
        targets = list(KNOWN_ENDPOINTS.values())

    if not targets:
        raise ValueError("no URLs to check - pass urls= or let the known endpoint list apply")

    results = [_probe_one(u, timeout) for u in targets]
    healthy = [r for r in results if r["healthy"]]
    unhealthy = [r for r in results if not r["healthy"]]

    return {
        "checked": len(results),
        "healthy": len(healthy),
        "unhealthy": len(unhealthy),
        "results": results,
        "all_healthy": not unhealthy,
    }