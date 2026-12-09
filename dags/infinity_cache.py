# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.233020
"""TTL cache for the unified knowledge bridge.

Avoids re-probing every endpoint on every 2-minute tick. Each probe result
is stored with a timestamp; if the next tick fires before the TTL expires,
the cached value is returned instead of hitting the network again.

The cache is file-backed (not in-memory) so it survives across task retries
and DagBag re-parses. One file per endpoint under infinity_memory/knowledge_bridge/cache/.
"""


from __future__ import annotations
__version__ = "1.0.0"

import json
import time
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
CACHE_DIR = PROJECT_ROOT / "infinity_memory" / "knowledge_bridge" / "cache"

# Per-endpoint TTL in seconds. Fast-changing services get short TTLs;
# slow-changing ones get longer.
DEFAULT_TTL = 60
ENDPOINT_TTL = {
    "airflow_api": 30,
    "windows_portal": 30,
    "wsl_portal_proxy": 30,
    "localsync": 30,
    "opencode_gateway": 60,
    "systemd_units": 60,
    "disk_space": 300,
    "memory": 60,
}


def _cache_path(key: str) -> Path:
    return CACHE_DIR / f"{key}.json"


def read_cache(key: str, ttl: int | None = None) -> dict | None:
    """Read a cached probe result if it exists and is still fresh.

    Returns None on cache miss, stale entry, or parse error.
    """
    path = _cache_path(key)
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return None

    ts = data.get("_cached_at", 0)
    effective_ttl = ttl if ttl is not None else ENDPOINT_TTL.get(key, DEFAULT_TTL)
    if time.time() - ts > effective_ttl:
        return None
    return data.get("value")


def write_cache(key: str, value: dict) -> None:
    """Write a probe result to cache with the current timestamp."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = _cache_path(key)
    payload = {"_cached_at": time.time(), "value": value}
    path.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")


def get_or_probe(key: str, probe_func, ttl: int | None = None) -> dict:
    """Return cached value if fresh, else call probe_func() and cache the result.

    probe_func is called only on cache miss or stale entry — this is the
    function that actually hits the network.
    """
    cached = read_cache(key, ttl)
    if cached is not None:
        return cached
    value = probe_func()
    write_cache(key, value)
    return value


def invalidate(key: str) -> None:
    """Force the next get_or_probe for this key to re-probe."""
    path = _cache_path(key)
    if path.exists():
        path.unlink()


def clear_all() -> int:
    """Clear the entire cache. Returns the number of files removed."""
    if not CACHE_DIR.exists():
        return 0
    count = 0
    for f in CACHE_DIR.glob("*.json"):
        f.unlink()
        count += 1
    return count


def cache_stats() -> dict:
    """Report cache hit/miss potential — how many entries exist and their age."""
    if not CACHE_DIR.exists():
        return {"entries": 0, "keys": []}
    entries = []
    for f in CACHE_DIR.glob("*.json"):
        try:
            data = json.loads(f.read_text(encoding="utf-8"))
            age = time.time() - data.get("_cached_at", 0)
            entries.append({
                "key": f.stem,
                "age_seconds": round(age, 1),
                "ttl": ENDPOINT_TTL.get(f.stem, DEFAULT_TTL),
                "fresh": age <= ENDPOINT_TTL.get(f.stem, DEFAULT_TTL),
            })
        except (json.JSONDecodeError, OSError):
            entries.append({"key": f.stem, "age_seconds": -1, "fresh": False})
    return {"entries": len(entries), "keys": entries}
