"""
SynthetixCrossMachine — Sync between Windows host and Mint/WSL
===============================================================

Sync targets:
- memory (tiered stores under memory_root)
- config (synthetix config.json)
- tools / skills / certifications

Transport on this box is the shared E: drive (Windows path
E:\\airflow_migration_project\\... == WSL path /mnt/e/airflow_migration_project/...),
plus optional SSH when a machine address is configured.
"""

import json
import time
import shutil
import hashlib
import threading
import subprocess
from pathlib import Path
from typing import Dict, Any, Optional, List
from datetime import datetime

try:
    from ..core.config import SynthetixConfig, MachineConfig, MachineType
except ImportError:
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from core.config import SynthetixConfig, MachineConfig, MachineType


SYNC_ITEMS = ['memory', 'config', 'skills', 'certifications', 'pipelines']


class SynthetixCrossMachine:
    """Cross-machine synchronization (Windows <-> Mint/WSL)"""

    def __init__(self, config: SynthetixConfig):
        self.config = config
        self._lock = threading.RLock()
        self._last_sync: Dict[str, Dict[str, Any]] = {}

    # ---------------------------------------------------------------- helpers
    def _local_root(self) -> Path:
        machine = getattr(self.config, 'primary_machine', None)
        base = machine.memory_root if machine else str(Path.home() / 'synthetix_memory')
        return Path(base) / 'synthetix'

    def _machine_path(self, machine: MachineConfig) -> Path:
        """Resolve the shared storage root visible from this OS"""
        root = machine.memory_root
        p = Path(root)
        if p.exists():
            return p / 'synthetix'
        # WSL view of the Windows E: drive
        alt = Path('/mnt/e/airflow_migration_project/unified_system/tools_memory/synthetix')
        if alt.exists():
            return alt
        return p / 'synthetix'

    def _file_digest(self, path: Path) -> str:
        try:
            h = hashlib.sha256()
            with open(path, 'rb') as f:
                for chunk in iter(lambda: f.read(65536), b''):
                    h.update(chunk)
            return h.hexdigest()
        except Exception:
            return ''

    def _copy_tree_diff(self, src: Path, dst: Path) -> Dict[str, int]:
        """Copy files that differ (by digest). Returns counts."""
        stats = {'copied': 0, 'skipped': 0, 'errors': 0}
        if not src.exists():
            return stats
        for f in src.rglob('*'):
            if not f.is_file():
                continue
            rel = f.relative_to(src)
            target = dst / rel
            try:
                if target.exists() and self._file_digest(target) == self._file_digest(f):
                    stats['skipped'] += 1
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(f, target)
                stats['copied'] += 1
            except Exception:
                stats['errors'] += 1
        return stats

    # ----------------------------------------------------------------- public
    def sync(self, source: str, target: str, items: List[str] = None) -> Dict[str, Any]:
        """
        Sync storage roots between two machine_ids (or 'local' for this machine).
        Direction: source -> target.
        """
        items = items or ['memory']
        src_machine = self.config.get_machine(source)
        dst_machine = self.config.get_machine(target)
        src_root = self._machine_path(src_machine) if src_machine else self._local_root()
        dst_root = self._machine_path(dst_machine) if dst_machine else self._local_root()

        started = time.time()
        detail: Dict[str, Any] = {}
        for item in items:
            if item == 'memory':
                subdirs = [t for t in ('hot', 'warm', 'cold', 'archive', 'backups')]
            elif item == 'config':
                subdirs = ['config']
            elif item == 'skills':
                subdirs = ['skills']
            elif item == 'certifications':
                subdirs = ['certification']
            elif item == 'pipelines':
                subdirs = ['pipelines']
            else:
                continue
            agg = {'copied': 0, 'skipped': 0, 'errors': 0}
            for sub in subdirs:
                st = self._copy_tree_diff(src_root / sub, dst_root / sub)
                for k in agg:
                    agg[k] += st[k]
            detail[item] = agg

        result = {
            'source': source,
            'target': target,
            'items': items,
            'detail': detail,
            'duration_s': round(time.time() - started, 3),
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'ok': all(v['errors'] == 0 for v in detail.values()),
        }
        with self._lock:
            self._last_sync[f'{source}->{target}'] = result
        return result

    def sync_all(self) -> Dict[str, Any]:
        """Sync local -> every other configured machine"""
        results = {}
        local_id = None
        for m in self.config.get_all_machines():
            if getattr(m, 'is_primary', False):
                local_id = m.machine_id
        for m in self.config.get_all_machines():
            if m.machine_id == local_id:
                continue
            results[m.machine_id] = self.sync(local_id or 'local', m.machine_id)
        return results

    def get_status(self, machine_id: str = None) -> Dict[str, Any]:
        """Reachability + last sync info for a machine (or all)"""
        machines = []
        if machine_id:
            if isinstance(machine_id, MachineConfig):
                machines = [machine_id]
            else:
                m = self.config.get_machine(machine_id)
                machines = [m] if m else []
        else:
            machines = self.config.get_all_machines()

        out = []
        for m in machines:
            root = self._machine_path(m)
            reachable = root.exists()
            probe = None
            if m.ip_address and m.machine_type != MachineType.WINDOWS:
                probe = self._ping(m.ip_address)
                reachable = reachable or probe
            out.append({
                'machine_id': m.machine_id,
                'hostname': m.hostname,
                'ip_address': m.ip_address,
                'machine_type': m.machine_type.value,
                'is_primary': m.is_primary,
                'storage_root': str(root),
                'storage_reachable': root.exists(),
                'network_reachable': probe,
                'reachable': reachable,
                'last_sync': next(
                    (v for k, v in self._last_sync.items()
                     if k.endswith('->' + m.machine_id)), None),
            })
        return {'machines': out, 'sync_history': dict(self._last_sync)}

    def _ping(self, host: str, timeout: int = 2) -> Optional[bool]:
        import sys
        try:
            if sys.platform == 'win32':
                cmd = ['ping', '-n', '1', '-w', str(timeout * 1000), host]
            else:
                cmd = ['ping', '-c', '1', '-W', str(timeout), host]
            r = subprocess.run(cmd, capture_output=True, timeout=timeout + 3)
            return r.returncode == 0
        except Exception:
            return None


def _is_windows() -> bool:
    import sys
    return sys.platform == 'win32'


def create_cross_machine(config: SynthetixConfig) -> SynthetixCrossMachine:
    return SynthetixCrossMachine(config)
