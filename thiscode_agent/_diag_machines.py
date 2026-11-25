"""Reproduce GET /machines 500 without touching the live server.

The route (api/server.py:959) does m.machine_type.value per machine, so a
machine_type that loaded as a plain str instead of MachineType raises
AttributeError -> 500. Print the real types rather than guess.
"""
import sys
import traceback
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from core.config import SynthetixConfig  # noqa: E402


def main() -> int:
    cfg = SynthetixConfig()
    machines = cfg.get_all_machines()
    print(f"config_path = {cfg.config_path}")
    print(f"machine count = {len(machines)}")
    for m in machines:
        mt = getattr(m, "machine_type", "<missing>")
        print(
            f"  id={getattr(m, 'machine_id', '?')!r} "
            f"machine_type={mt!r} type={type(mt).__name__} "
            f"has_value={hasattr(mt, 'value')}"
        )
    print("--- route body ---")
    try:
        out = []
        for m in machines:
            out.append(
                {
                    "machine_id": m.machine_id,
                    "machine_type": m.machine_type.value,
                    "hostname": m.hostname,
                    "ip_address": m.ip_address,
                    "is_primary": m.is_primary,
                }
            )
        print(f"OK {out}")
        return 0
    except Exception:
        traceback.print_exc()
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
