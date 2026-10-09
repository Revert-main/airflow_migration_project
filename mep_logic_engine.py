# Created: 2026-09-21 22:05:00 (UTC+7)
# Purpose: Core Logic Engine for MEP Prototype system. Parses schemas and triggers maintenance.

import json
import os
import sys
from datetime import datetime
from pathlib import Path

# Resolve relative to this file so it works regardless of the task CWD and on
# both Windows and WSL. Previously "mep_proto/schemas/mep_schema.json" was
# resolved against the process CWD, which never contained it - the schema
# silently failed to load and the health DAG reported "All systems normal."
# forever.
_DEFAULT_SCHEMA = Path(__file__).resolve().parent.parent / "mep_proto" / "schemas" / "mep_schema.json"

# The project root copy sits next to mep_proto/, so look one level up as a
# fallback for when this module is imported from the project root.
if not _DEFAULT_SCHEMA.exists():
    _DEFAULT_SCHEMA = Path(__file__).resolve().parent / "mep_proto" / "schemas" / "mep_schema.json"

if hasattr(sys.stdout, "reconfigure"):
    # Windows console defaults to cp874, which cannot encode the emoji used in
    # the log output below.
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

class MEPLogicEngine:
    def __init__(self, schema_path=None):
        self.schema_path = Path(schema_path) if schema_path else _DEFAULT_SCHEMA
        self.components = self._load_schema()

    def _load_schema(self):
        """Load the MEP prototype schema.

        Raises instead of returning {} on failure: an empty component set is
        indistinguishable from a healthy one and produces a false negative.
        """
        try:
            with open(self.schema_path, 'r', encoding='utf-8') as f:
                return json.load(f).get("components", {})
        except Exception as e:
            raise RuntimeError(f"Failed to load MEP schema from {self.schema_path}: {e}") from e

    def get_critical_components(self):
        """Identify components that need immediate attention."""
        return [cid for cid, data in self.components.items() if data.get("criticality") == "high"]

    def generate_maintenance_plan(self):
        """Generate a maintenance plan based on component intervals."""
        plan = {}
        for cid, data in self.components.items():
            name = data.get("name", cid)
            plan[cid] = {
                "name": name,
                "action": f"Inspect {name}",
                "interval": data.get("check_interval", "unspecified")
            }
        return plan

if __name__ == "__main__":
    # Quick Test
    engine = MEPLogicEngine()
    print(f"MEP Engine Online. Components found: {len(engine.components)}")
    print(f"Critical Components: {engine.get_critical_components()}")
