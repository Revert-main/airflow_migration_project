# Created: 2026-09-21 22:50:00 (UTC+7)
# Purpose: The Nexus Core - Unified Control Plane for the entire Ecosystem.
# Capabilities: Self-Awareness, Automated Validation, Cross-Module Orchestration.

import os
import json
import re
import sys
from pathlib import Path
from db_manager import DBManager
from log_manager import LogManager
from mep_logic_engine import MEPLogicEngine

if hasattr(sys.stdout, "reconfigure"):
    # Windows console defaults to cp874, which cannot encode the emoji below.
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

# Resolve relative to this file so NexusCore works from any CWD on Windows and WSL.
# Under Nuitka --onefile (build_dll.py) __file__ points inside the temp
# extraction dir, so whoiswho.json would be looked for there and nowhere else.
# Measured on this box: sys.executable is the inner temp python.exe in that
# mode, but sys.argv[0] and NUITKA_ONEFILE_DIRECTORY both name the outer
# exe's directory (the project root). First existing candidate wins.
def _resolve_root():
    here = Path(__file__).resolve().parent
    candidates = [here]
    onefile_dir = os.environ.get("NUITKA_ONEFILE_DIRECTORY")
    if onefile_dir:
        candidates.append(Path(onefile_dir))
    if sys.argv and sys.argv[0]:
        candidates.append(Path(sys.argv[0]).resolve().parent)
    candidates.append(Path(sys.executable).resolve().parent)
    candidates.append(Path.cwd())
    for candidate in candidates:
        if (candidate / "whoiswho.json").exists():
            return candidate
    return here


ROOT = _resolve_root()

# whoiswho values are written as "path (description)", e.g. ".venv/" or
# "mep_logic_engine.py". Only the first token is ever a real path.
_DESC_RE = re.compile(r"\s*\([^)]*\)\s*$")


def _split_value(value):
    """Split 'name.py (what it is)' into ('name.py', 'what it is')."""
    if not isinstance(value, str):
        return "", ""
    m = _DESC_RE.search(value)
    if m:
        return value[: m.start()].strip(), value[m.start() :].strip()
    return value.strip(), ""


class NexusCore:
    def __init__(self, root=None):
        self.root = Path(root) if root else ROOT
        self.db = DBManager()
        self.logs = LogManager()
        self.mep = MEPLogicEngine()
        self.identity = self._load_identity()

    def _load_identity(self):
        # whoiswho.json used to start with '#' comment lines, which made every
        # json.load() call raise and killed every consumer of this class.
        with open(self.root / "whoiswho.json", "r", encoding="utf-8") as f:
            return json.load(f)

    def system_pulse_check(self):
        """
        Self-Healing Logic: Checks if all registered components in whoiswho
        actually exist on the disk.
        """
        print("💓 [NEXUS] Performing System Pulse Check...")
        results = {}
        # The JSON key is "who_is_who"; the code read "whois_who" and raised
        # KeyError on every call.
        matrix = self.identity.get("who_is_who")
        if not matrix:
            raise RuntimeError(
                "whoiswho.json has no 'who_is_who' section - identity file is malformed"
            )
        for category, components in matrix.items():
            for name, value in components.items():
                path, _ = _split_value(value)
                # "migration_logs/*.json" is a glob, not a path: probe the
                # directory that contains it.
                if "*" in path:
                    path = path.split("*")[0].strip().rstrip("/\\")
                # Entries like "Apache Airflow 3.x" are prose, not resources.
                if not path or (" " in path and "/" not in path and "\\" not in path):
                    results[name] = "ℹ️  not a path"
                    continue
                probe = self.root / path
                if probe.exists():
                    results[name] = "✅ ONLINE"
                else:
                    results[name] = "❌ MISSING"
        return results

    def evolve_system(self):
        """
        Dynamic Expansion: Automatically creates missing core directories
        defined in the Root Map.
        """
        print("🧬 [NEXUS] Evolving System Structure...")
        required_dirs = ["extra_storage", "mep_proto", "logs", "dags"]
        created = []
        for d in required_dirs:
            # os.path.join / Path, not f"{root}\\{d}" - on WSL a backslash is
            # just a character in the directory name.
            target = self.root / d
            if not target.exists():
                target.mkdir(parents=True, exist_ok=True)
                created.append(d)
        return {"status": "Evolution Complete.", "created": created}


if __name__ == "__main__":
    nexus = NexusCore()
    print(nexus.system_pulse_check())
    print(nexus.evolve_system())
