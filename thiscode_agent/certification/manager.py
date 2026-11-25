"""
SynthetixCertification — Program / file / tool / skill / model certification
=============================================================================

Issues signed-looking certificates (HMAC-style digest over the target identity)
at levels: bronze, silver, gold, platinum.

Certificates persist under memory_root/certification/certificates.json so both
Part 1 (portal tools_memory) and Part 2 can read them.
"""

import json
import hmac
import hashlib
import secrets
import threading
from pathlib import Path
from typing import Dict, Any, Optional, List
from datetime import datetime, timedelta

try:
    from ..core.config import SynthetixConfig
except ImportError:
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from core.config import SynthetixConfig


LEVELS = ['bronze', 'silver', 'gold', 'platinum']
TARGET_TYPES = ['program', 'file', 'tool', 'skill', 'model', 'pipeline', 'api']


class SynthetixCertification:
    """Issues and verifies certifications for programs and components"""

    def __init__(self, config: SynthetixConfig):
        self.config = config
        self._lock = threading.RLock()
        self._store: Optional[Path] = None
        self._certs: Dict[str, Dict[str, Any]] = {}
        self._secret = self._get_secret()
        self._load()

    # ------------------------------------------------------------------ setup
    def _get_secret(self) -> bytes:
        """Local signing secret (not a network credential; stored in config dir)"""
        secret = self.config.get('certification.secret')
        if not secret:
            secret = secrets.token_hex(32)
            self.config.set('certification.secret', secret)
        return str(secret).encode('utf-8')

    def _store_path(self) -> Path:
        machine = getattr(self.config, 'primary_machine', None)
        base = machine.memory_root if machine else str(Path.home() / 'synthetix_memory')
        return Path(base) / 'synthetix' / 'certification' / 'certificates.json'

    def _load(self) -> None:
        try:
            self._store = self._store_path()
            if self._store.exists():
                self._certs = json.loads(self._store.read_text(encoding='utf-8'))
        except Exception:
            self._certs = {}

    def _save(self) -> None:
        try:
            self._store.parent.mkdir(parents=True, exist_ok=True)
            self._store.write_text(
                json.dumps(self._certs, ensure_ascii=False, indent=2), encoding='utf-8')
        except Exception:
            pass

    # ---------------------------------------------------------------- signing
    def _sign(self, payload: str) -> str:
        return hmac.new(self._secret, payload.encode('utf-8'), hashlib.sha256).hexdigest()

    # ----------------------------------------------------------------- public
    def certify(self, target_type: str, target_id: str, level: str = 'silver',
                criteria: Dict[str, Any] = None) -> Dict[str, Any]:
        if target_type not in TARGET_TYPES:
            return {'error': f'unknown target_type: {target_type}',
                    'allowed': TARGET_TYPES}
        if level not in LEVELS:
            return {'error': f'unknown level: {level}', 'allowed': LEVELS}

        cert_id = 'cert-' + hashlib.sha256(
            f'{target_type}:{target_id}:{level}'.encode('utf-8')).hexdigest()[:16]
        issued = datetime.utcnow()
        expires = issued + timedelta(days=365 if level in ('gold', 'platinum') else 180)

        cert = {
            'cert_id': cert_id,
            'target_type': target_type,
            'target_id': target_id,
            'level': level,
            'criteria': criteria or {},
            'issued': issued.isoformat() + 'Z',
            'expires': expires.isoformat() + 'Z',
            'issuer': 'Synthetix',
            'machine': getattr(self.config, 'hostname', None) or 'local',
            'revoked': False,
        }
        cert['signature'] = self._sign(
            f"{cert['cert_id']}|{cert['target_id']}|{cert['level']}|{cert['issued']}")

        with self._lock:
            self._certs[cert_id] = cert
            self._save()
        return cert

    def get(self, cert_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            return self._certs.get(cert_id)

    def list(self, target_type: str = None, target_id: str = None) -> List[Dict[str, Any]]:
        with self._lock:
            out = []
            for c in self._certs.values():
                if target_type and c['target_type'] != target_type:
                    continue
                if target_id and c['target_id'] != target_id:
                    continue
                out.append(c)
        return sorted(out, key=lambda c: c['issued'], reverse=True)

    def verify(self, cert_id: str) -> bool:
        """True when signature matches, not revoked and not expired"""
        cert = self.get(cert_id)
        if not cert or cert.get('revoked'):
            return False
        expected = self._sign(
            f"{cert['cert_id']}|{cert['target_id']}|{cert['level']}|{cert['issued']}")
        if not hmac.compare_digest(expected, cert.get('signature', '')):
            return False
        try:
            expires = datetime.fromisoformat(cert['expires'].replace('Z', '+00:00'))
            if datetime.now(expires.tzinfo) > expires:
                return False
        except Exception:
            return False
        return True

    def revoke(self, cert_id: str, reason: str = '') -> bool:
        with self._lock:
            cert = self._certs.get(cert_id)
            if not cert:
                return False
            cert['revoked'] = True
            cert['revoked_reason'] = reason
            cert['revoked_at'] = datetime.utcnow().isoformat() + 'Z'
            self._save()
            return True

    def status(self, cert_id: str) -> str:
        if not self.get(cert_id):
            return 'not_found'
        if self.get(cert_id).get('revoked'):
            return 'revoked'
        return 'valid' if self.verify(cert_id) else 'expired_or_tampered'


def create_certification(config: SynthetixConfig) -> SynthetixCertification:
    return SynthetixCertification(config)
