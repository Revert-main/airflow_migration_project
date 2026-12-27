#!/usr/bin/env python3
"""WhatisThis master key generator — part of the program itself.

This is the single source of the master API key that gates the entire
program (Part 1 portal + Part 2 agent). The key is derived deterministically
from a master secret so the owner can always regenerate the exact same key
from that secret. Without the secret, a cryptographically random key is
generated (and stored, so it persists across runs).

Usage:
    python api_keygen.py                       # random key (stored)
    python api_keygen.py --out config/api_key.json
    python api_keygen.py --secret "my master secret"  # deterministic key
    python api_keygen.py --secret "x" --rotate        # replace with derived
    python api_keygen.py --print --secret "x"         # show derived key
    python api_keygen.py --show                       # print stored key

The derived key uses PBKDF2-HMAC-SHA256 with a fixed salt tied to the
program identity. The secret is never written to disk; only the derived
API key is stored. Rotating the key WITHOUT the secret produces a new
random key (breaking existing clients). Rotating WITH the secret re-derives
the same key (safe for clients).

By default nothing secret is printed. Use --print or --show when the
key itself is what you came for.
"""
import argparse
import hashlib
import hmac
import json
import os
import secrets
import sys
from datetime import datetime, timezone
from pathlib import Path

# Program identity salt — changing this changes every derived key.
# This is the "program's own secret" that makes derived keys unique to
# WhatisThis and not reusable for another program.
PROGRAM_SALT = b'WhatisThis-v2.1.0-master-salt'
KEY_PREFIX = 'sk-synthetix-'
DEFAULT_OUT = Path(__file__).resolve().parent.parent / 'config' / 'api_key.json'
PBKDF2_ITERATIONS = 200_000


def derive_key(secret: str) -> str:
    """Derive the master API key from the owner's secret.

    PBKDF2-HMAC-SHA256 with program-specific salt and high iteration count.
    Output is 32 bytes -> 43 url-safe chars after base64url (no padding).
    """
    dk = hashlib.pbkdf2_hmac(
        'sha256',
        secret.encode('utf-8'),
        PROGRAM_SALT,
        PBKDF2_ITERATIONS,
        dklen=32,
    )
    # url-safe base64 without padding, same alphabet as secrets.token_urlsafe
    b64 = __import__('base64').urlsafe_b64encode(dk).decode('ascii').rstrip('=')
    return KEY_PREFIX + b64


def random_key() -> str:
    return KEY_PREFIX + secrets.token_urlsafe(32)


def fingerprint(key: str) -> str:
    """Stable, non-reversible handle for a key."""
    return hashlib.sha256(key.encode('utf-8')).hexdigest()[:16]


def read_existing(path: Path):
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
    except (ValueError, OSError):
        return None
    key = data.get('api_key')
    return key if isinstance(key, str) and key else None


def main(argv=None):
    ap = argparse.ArgumentParser(prog='api_keygen',
                                 description='WhatisThis master API key generator')
    ap.add_argument('--out', default=str(DEFAULT_OUT),
                    help='where to write the key (default %s)' % DEFAULT_OUT)
    ap.add_argument('--secret', default=None,
                    help='master secret to derive the key deterministically')
    ap.add_argument('--rotate', action='store_true',
                    help='replace existing key (with --secret re-derives same key)')
    ap.add_argument('--print', action='store_true',
                    help='also write the key to stdout (off by default)')
    ap.add_argument('--show', action='store_true',
                    help='print the stored key and exit')
    ap.add_argument('--json', action='store_true', help='print JSON')
    args = ap.parse_args(argv)

    out = Path(args.out).expanduser()

    if args.show:
        key = read_existing(out)
        if not key:
            print('no key at %s' % out, file=sys.stderr)
            return 1
        if args.json:
            print(json.dumps({'api_key': key, 'key_file': str(out)}))
        else:
            print(key)
        return 0

    # Determine the key: derive from secret if given, else random.
    if args.secret is not None:
        key = derive_key(args.secret)
        source = 'derived'
    else:
        key = random_key()
        source = 'random'

    existing = read_existing(out)
    if existing and not args.rotate:
        report = {'key_file': str(out), 'created': None, 'rotated': False,
                  'reused': True, 'source': source,
                  'fingerprint': fingerprint(existing)}
        if args.print:
            report['api_key'] = existing
        if args.json:
            print(json.dumps(report))
        else:
            print('existing key kept: %s' % out)
            print('fingerprint: %s' % report['fingerprint'])
            if args.print:
                print(existing)
            else:
                print('run again with --print to see the key itself')
        return 0

    out.parent.mkdir(parents=True, exist_ok=True)
    previous = None
    if out.exists():
        try:
            previous = json.loads(out.read_text(encoding='utf-8')).get('api_key')
        except (ValueError, OSError):
            previous = None

    payload = {
        'api_key': key,
        'created': datetime.now(timezone.utc).isoformat(),
        'rotated': bool(previous),
        'reused': False,
        'source': source,
    }
    # 600 is owner-only read/write: a key is a secret and must not be
    # world-readable on a shared machine.
    tmp = out.with_suffix(out.suffix + '.tmp')
    tmp.write_text(json.dumps(payload, indent=2), encoding='utf-8')
    try:
        os.chmod(tmp, 0o600)
    except OSError:
        pass
    tmp.replace(out)

    report = {'key_file': str(out), 'created': payload['created'],
              'rotated': payload['rotated'], 'reused': False,
              'source': source, 'fingerprint': fingerprint(key)}
    if args.print:
        report['api_key'] = key

    if args.json:
        print(json.dumps(report))
    else:
        verb = 'rotated' if previous else 'generated'
        if args.secret is not None:
            verb += ' (derived from secret)'
        print('%s key: %s' % (verb, out))
        print('fingerprint: %s' % report['fingerprint'])
        if args.print:
            print(key)
        else:
            print('run again with --print to see the key itself')
        if previous and args.secret is None:
            print('\nprevious key no longer valid -- update every client that holds it')
    return 0


if __name__ == '__main__':
    sys.exit(main())
