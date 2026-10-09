# Created: 2026-09-21 22:05:00 (UTC+7)
# Purpose: Core Logic Engine for MEP Prototype system. Parses schemas and triggers maintenance.

import json
import os
from datetime import datetime

class MEPLogicEngine:
    def __init__(self, schema_path="mep_proto/schemas/mep_schema.json"):
        self.schema_path = schema_path
        self.components = self._load_schema()

    def _load_schema(self):
        """Load the MEP prototype schema."""
        try:
            with open(self.schema_path, 'r', encoding='utf-8') as f:
                return json.load(f).get("components", {})
        except Exception as e:
            print(f"Error loading MEP schema: {e}")
            return {}

    def get_critical_components(self):
        """Identify components that need immediate attention."""
        return [cid for cid, data in self.components.items() if data.get("criticality") == "high"]

    def generate_maintenance_plan(self):
        """Generate a maintenance plan based on component intervals."""
        plan = {}
        for cid, data in self.components.items():
            plan[cid] = {
                "name": data["name"],
                "action": f"Inspect {data['name']}",
                "interval": data["check_interval"]
            }
        return plan

if __name__ == "__main__":
    # Quick Test
    engine = MEPLogicEngine()
    print(f"MEP Engine Online. Components found: {len(engine.components)}")
    print(f"Critical Components: {engine.get_critical_components()}")
