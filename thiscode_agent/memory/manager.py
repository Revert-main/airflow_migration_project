"""
SynthetixMemory — Tiered memory system (hot / warm / cold / archive)
=====================================================================

Storage tiers:
- hot     : in-process RAM dict, immediate access
- warm    : JSON files on fast SSD (memory_root/warm)
- cold    : JSON files on slower storage (memory_root/cold)
- archive : gzipped JSON (memory_root/archive)

Provides put/get/delete/search plus backup/restore of any tier.
Storage root comes from config (primary machine memory_root, on E:).
"""

import os
import json
import gzip
import shutil
import hashlib
import threading
from pathlib import Path
from typing import Dict, Any, Optional, List
from datetime import datetime

try:
    from ..core.config import SynthetixConfig, MemoryTier
except ImportError:  # standalone use
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from core.config import SynthetixConfig, MemoryTier


class SynthetixMemory:
    """Tiered persistent memory store"""

    def __init__(self, config: SynthetixConfig):
        self.config = config
        self._lock = threading.RLock()
        self._hot: Dict[str, Dict[str, Any]] = {}
        self.root: Optional[Path] = None
        self.selected_tier = MemoryTier.WARM
        self._initialized = False

    # ------------------------------------------------------------------ setup
    def initialize(self) -> bool:
        """Create tier directories under the memory root"""
        with self._lock:
            base = self.config.get('memory.root')
            if not base:
                machine = getattr(self.config, 'primary_machine', None)
                base = machine.memory_root if machine else str(Path.home() / 'synthetix_memory')
            self.root = Path(base) / 'synthetix'
            for tier in MemoryTier:
                (self.root / tier.value).mkdir(parents=True, exist_ok=True)
            tier_name = self.config.get('memory.selected_tier', 'warm')
            try:
                self.selected_tier = MemoryTier(tier_name)
            except ValueError:
                self.selected_tier = MemoryTier.WARM
            self._load_hot()
            self._initialized = True
        return True

    def _path_for(self, key: str, tier: MemoryTier) -> Path:
        digest = hashlib.sha256(key.encode('utf-8')).hexdigest()[:16]
        ext = '.json.gz' if tier == MemoryTier.ARCHIVE else '.json'
        safe = ''.join(c if c.isalnum() or c in '-_.' else '_' for c in key)[:80]
        return self.root / tier.value / f'{safe}__{digest}{ext}'

    def _load_hot(self) -> None:
        """Warm the hot tier from disk (hot tier persists across restarts as cache)"""
        hot_dir = self.root / MemoryTier.HOT.value
        for f in hot_dir.glob('*.json'):
            try:
                rec = json.loads(f.read_text(encoding='utf-8'))
                self._hot[rec['key']] = rec
            except Exception:
                continue

    # ------------------------------------------------------------------- crud
    def put(self, key: str, value: Any, tier: MemoryTier = MemoryTier.WARM,
            tags: List[str] = None) -> bool:
        if not self._initialized and not self.initialize():
            return False
        record = {
            'key': key,
            'value': value,
            'tier': tier.value,
            'tags': tags or [],
            'updated': datetime.utcnow().isoformat() + 'Z',
        }
        with self._lock:
            try:
                path = self._path_for(key, tier)
                path.parent.mkdir(parents=True, exist_ok=True)
                payload = json.dumps(record, ensure_ascii=False, indent=None)
                if tier == MemoryTier.ARCHIVE:
                    with gzip.open(path, 'wt', encoding='utf-8') as f:
                        f.write(payload)
                else:
                    path.write_text(payload, encoding='utf-8')
                if tier == MemoryTier.HOT:
                    self._hot[key] = record
                elif key in self._hot:
                    # keep hot copy in sync so reads stay fast
                    self._hot[key] = record
                return True
            except Exception:
                return False

    def get(self, key: str, tier: MemoryTier = None) -> Any:
        if not self._initialized and not self.initialize():
            return None
        tiers = [tier] if tier else list(MemoryTier)
        with self._lock:
            for t in tiers:
                if t == MemoryTier.HOT and key in self._hot:
                    return self._hot[key]['value']
                path = self._path_for(key, t)
                if not path.exists():
                    continue
                try:
                    if t == MemoryTier.ARCHIVE:
                        with gzip.open(path, 'rt', encoding='utf-8') as f:
                            rec = json.load(f)
                    else:
                        rec = json.loads(path.read_text(encoding='utf-8'))
                    if t != MemoryTier.HOT:
                        self._hot[key] = rec  # promote read cache
                    return rec['value']
                except Exception:
                    continue
        return None

    def delete(self, key: str, tier: MemoryTier = None) -> bool:
        if not self._initialized and not self.initialize():
            return False
        tiers = [tier] if tier else list(MemoryTier)
        deleted = False
        with self._lock:
            for t in tiers:
                path = self._path_for(key, t)
                if path.exists():
                    try:
                        path.unlink()
                        deleted = True
                    except Exception:
                        pass
            if key in self._hot:
                del self._hot[key]
                deleted = True
        return deleted

    def search(self, query: str, tier: MemoryTier = None, limit: int = 200) -> List[Dict]:
        """Substring match over keys, tags and stringified values"""
        if not self._initialized and not self.initialize():
            return []
        tiers = [tier] if tier else list(MemoryTier)
        q = (query or '').lower()
        results = []
        with self._lock:
            for t in tiers:
                folder = self.root / t.value
                pattern = '*.json.gz' if t == MemoryTier.ARCHIVE else '*.json'
                for f in folder.glob(pattern):
                    try:
                        if t == MemoryTier.ARCHIVE:
                            with gzip.open(f, 'rt', encoding='utf-8') as fh:
                                rec = json.load(fh)
                        else:
                            rec = json.loads(f.read_text(encoding='utf-8'))
                    except Exception:
                        continue
                    hay = ' '.join([
                        str(rec.get('key', '')),
                        ' '.join(rec.get('tags', [])),
                        str(rec.get('value', ''))[:2000],
                    ]).lower()
                    if q in hay:
                        results.append({
                            'key': rec.get('key'),
                            'tier': rec.get('tier'),
                            'tags': rec.get('tags', []),
                            'updated': rec.get('updated'),
                        })
                        if len(results) >= limit:
                            return results
        return results

    # ------------------------------------------------------------- tier admin
    def select_tier(self, tier: MemoryTier) -> bool:
        self.selected_tier = tier
        self.config.set('memory.selected_tier', tier.value)
        return True

    def tier_stats(self) -> Dict[str, Any]:
        stats = {}
        if not self._initialized:
            return stats
        for t in MemoryTier:
            folder = self.root / t.value
            files = list(folder.glob('*')) if folder.exists() else []
            stats[t.value] = {
                'count': len(files),
                'bytes': sum(f.stat().st_size for f in files if f.is_file()),
            }
        stats['hot_resident'] = len(self._hot)
        return stats

    def _move_tier(self, src: MemoryTier, dst: MemoryTier) -> int:
        moved = 0
        src_dir = self.root / src.value
        for f in list(src_dir.glob('*.json')) + list(src_dir.glob('*.json.gz')):
            try:
                rec_key = f.name.split('__')[0]
                if src == MemoryTier.ARCHIVE:
                    with gzip.open(f, 'rt', encoding='utf-8') as fh:
                        rec = json.load(fh)
                else:
                    rec = json.loads(f.read_text(encoding='utf-8'))
                if self.put(rec['key'], rec['value'], dst, rec.get('tags', [])):
                    f.unlink()
                    moved += 1
            except Exception:
                continue
        return moved

    def promote(self, key: str, to_tier: MemoryTier) -> bool:
        """Move one key up/down the tier ladder, preserving its value"""
        value = self.get(key)
        if value is None:
            return False
        # find source tier
        for t in MemoryTier:
            if self._path_for(key, t).exists():
                if t == to_tier:
                    return True
                if self.put(key, value, to_tier):
                    old = self._path_for(key, t)
                    if old.exists():
                        old.unlink()
                    return True
                return False
        return False

    # ---------------------------------------------------------------- backup
    def backup(self, tier: MemoryTier = None) -> str:
        if not self._initialized and not self.initialize():
            return ''
        stamp = datetime.utcnow().strftime('%Y%m%d-%H%M%S')
        backup_id = f'backup-{tier.value if tier else "all"}-{stamp}'
        dest = self.root / 'backups' / backup_id
        dest.mkdir(parents=True, exist_ok=True)
        tiers = [tier] if tier else list(MemoryTier)
        with self._lock:
            for t in tiers:
                src = self.root / t.value
                if src.exists():
                    shutil.copytree(src, dest / t.value, dirs_exist_ok=True)
            manifest = {
                'backup_id': backup_id,
                'created': datetime.utcnow().isoformat() + 'Z',
                'tiers': [t.value for t in tiers],
            }
            (dest / 'manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
        return backup_id

    def restore(self, backup_id: str, tier: MemoryTier = None) -> bool:
        if not self._initialized and not self.initialize():
            return False
        src = self.root / 'backups' / backup_id
        if not src.exists():
            return False
        with self._lock:
            for t_dir in src.iterdir():
                if not t_dir.is_dir():
                    continue
                if tier and t_dir.name != tier.value:
                    continue
                dest = self.root / t_dir.name
                dest.mkdir(parents=True, exist_ok=True)
                for f in t_dir.glob('*'):
                    shutil.copy2(f, dest / f.name)
        self._load_hot()
        return True

    def list_backups(self) -> List[Dict]:
        backups = []
        bdir = self.root / 'backups' if self.root else None
        if bdir and bdir.exists():
            for d in sorted(bdir.iterdir()):
                manifest = d / 'manifest.json'
                if manifest.exists():
                    try:
                        backups.append(json.loads(manifest.read_text(encoding='utf-8')))
                    except Exception:
                        continue
        return backups


def create_memory(config: SynthetixConfig) -> SynthetixMemory:
    mem = SynthetixMemory(config)
    mem.initialize()
    return mem
