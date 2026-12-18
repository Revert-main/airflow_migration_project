#!/usr/bin/env python3
"""Resolve file types for the portal, and refresh the tables behind them.

Three subcommands:

  pull      fetch mime_types / syntaxes / extensions from the anyfile-notepad
            admin API into data/anyfile_mime.json
  resolve   answer {content_type, ace_mode, display_name, is_text} for an
            extension or a path
  check     diff the upstream extension list against DAGFILE_MIME in
            chocolate_server/server.cjs and report what is missing or wrong

Why this exists: the portal hand-codes its extension -> Content-Type table
(server.cjs:7766 DAGFILE_MIME) and hand-codes its language labels
(pages/codex.html:545, 32 entries). anyfile-notepad publishes both, curated,
with an ACE editor mode for every syntax. This script is the bridge -- and the
guard, because upstream has rows that must not be copied (see TRAPS below).

Provenance: the pull path implements the firepwd algorithm
(https://github.com/lclevy/firepwd) to read the Firefox-saved credential.
The password is decrypted in-process, used to build an HTTP Basic header, and
never printed or written to disk.

TRAPS -- values deliberately NOT taken from upstream:
  .rs  -> application/rls-services+xml   (mime-db collision: Real Networks)
  .ts  -> video/mp2t                    (mime-db collision: MPEG transport)
  .pml*-> */*                           (not a valid Content-Type)
  .asciidoc with syntax "ActionScript"  (wrong syntax)
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import shutil
import sqlite3
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from hashlib import pbkdf2_hmac, sha1
from pathlib import Path

# tools/ -> project root
ROOT = Path(__file__).resolve().parent.parent
SERVER_CJS = ROOT / "chocolate_server" / "server.cjs"
CACHE = ROOT / "data" / "anyfile_mime.json"

API_BASE = "https://api.anyfile-notepad.semaan.ca"
ENDPOINTS = ("/mime_types", "/syntaxes", "/extensions", "/settings")

# Extensions whose upstream value is wrong; resolve() forces these instead.
# Keep in sync with the comment block at server.cjs:7783.
REJECTED = {
    ".rs": "text/plain; charset=utf-8",
    ".ts": "text/plain; charset=utf-8",
}

# mime families that are text even though they do not start with "text/"
TEXTISH = {
    "application/json", "application/xml", "application/yaml", "application/sql",
    "application/javascript", "application/x-sh", "application/x-httpd-php",
    "application/x-perl", "application/x-tex", "application/vnd.ctc-posml",
    "application/x-actionscript", "image/svg+xml",
}

# ACE mode for portal extensions anyfile's 54-row table does not cover.
# These are ACE's own standard mode names, NOT anyfile data -- provenance
# differs, so keep them separate from the cache. Media/archives (.png .zip
# .pdf .parquet ...) are absent on purpose: they are never highlighted.
FALLBACK_ACE = {
    ".bat": "batch", ".cc": "c_cpp", ".cfg": "ini", ".cjs": "javascript",
    ".csv": "plain_text", ".env": "ini", ".jsonc": "json", ".jsx": "javascript",
    ".log": "plain_text", ".mjs": "javascript", ".pyi": "python",
    ".rs": "rust", ".toml": "ini", ".ts": "typescript", ".tsv": "plain_text",
    ".tsx": "typescript", ".vue": "html", ".yml": "yaml",
}

CKA_ID = bytes.fromhex("f8000000000000000000000000000001")
PW_CHECK = b"password-check\x02\x02"


# --------------------------------------------------------------------------
# Firefox credential decryption (firepwd.py:164/311/379/179)
# --------------------------------------------------------------------------

def _moz_3des(global_salt: bytes, master_pw: bytes, entry_salt: bytes, data: bytes) -> bytes:
    """firepwd.py:164 decryptMoz3DES -- SHA1/HMAC ladder into a 3DES key."""
    import hmac

    hp = sha1(global_salt + master_pw).digest()
    pes = entry_salt + b"\x00" * (20 - len(entry_salt))
    chp = sha1(hp + entry_salt).digest()
    k1 = hmac.new(chp, pes + entry_salt, sha1).digest()
    tk = hmac.new(chp, pes, sha1).digest()
    k2 = hmac.new(chp, tk + entry_salt, sha1).digest()
    k = k1 + k2
    from Crypto.Cipher import DES3

    return DES3.new(k[:24], DES3.MODE_CBC, k[-8:]).decrypt(data)


def _decrypt_pbe(decoded, master_pw: bytes, global_salt: bytes) -> bytes:
    """firepwd.py:311 decryptPBE.

    `decoded` is the raw tuple from pyasn1's decoder.decode(), NOT the value:
    firepwd passes the tuple through, so indexing starts at [0][0][0].
    Stripping the tuple shifts every index by one and yields the first arc of
    the OID ("1") instead of the algorithm string.
    """
    from Crypto.Cipher import AES
    from pyasn1.codec.der import decoder  # noqa: F401  (imported for parity)

    algo = str(decoded[0][0][0])
    if algo == "1.2.840.113549.1.12.5.1.3":  # pbeWithSha1AndTripleDES-CBC
        entry_salt = decoded[0][0][1][0].asOctets()
        return _moz_3des(global_salt, master_pw, entry_salt, decoded[0][1].asOctets())
    if algo == "1.2.840.113549.1.5.13":  # pkcs5 PBES2
        pbes2 = decoded[0][0][1]
        if str(pbes2[0][0]) != "1.2.840.113549.1.5.12":
            raise ValueError("expected PBKDF2 key derivation")
        kdf = pbes2[0][1]
        entry_salt, iterations, key_len = kdf[0].asOctets(), int(kdf[1]), int(kdf[2])
        if str(pbes2[1][0]) != "2.16.840.1.101.3.4.1.42":
            raise ValueError("expected aes256-CBC")
        # The IV carries its DER tag/length prefix (04 0e); see firepwd.py:371.
        iv = b"\x04\x0e" + pbes2[1][1].asOctets()
        k = sha1(global_salt + master_pw).digest()
        key = pbkdf2_hmac("sha256", k, entry_salt, iterations, dklen=key_len)
        return AES.new(key, AES.MODE_CBC, iv).decrypt(decoded[0][1].asOctets())
    raise ValueError(f"unsupported PBE algorithm {algo}")


def _firefox_profile() -> Path:
    """Locate the default profile from profiles.ini rather than guessing a hash."""
    base = Path.home() / "AppData" / "Roaming" / "Mozilla" / "Firefox"
    ini = base / "profiles.ini"
    if not ini.exists():
        raise SystemExit(f"profiles.ini not found at {ini}")
    text = ini.read_text(encoding="utf-8", errors="replace")
    # Prefer Install*/Default (what Firefox actually opens), else Profile*/Default=1
    for pat in (r"Default=(Profiles/\S+)", r"Path=(Profiles/\S+)"):
        for m in re.finditer(pat, text):
            cand = base / m.group(1).replace("/", "\\")
            if (cand / "logins.json").exists():
                return cand
    raise SystemExit("no Firefox profile with logins.json found")


def _read_key(profile: Path) -> bytes:
    """firepwd.py:379 getKey -- verify password-check, then unwrap the NSS key."""
    from pyasn1.codec.der import decoder

    # Firefox may hold key4.db open; snapshot it for a stable read.
    tmp = CACHE.with_suffix(".key4.tmp")
    shutil.copyfile(profile / "key4.db", tmp)
    try:
        conn = sqlite3.connect(tmp)
        try:
            cur = conn.cursor()
            global_salt, item2 = cur.execute(
                "SELECT item1,item2 FROM metadata WHERE id='password'"
            ).fetchone()
            if _decrypt_pbe(decoder.decode(item2), b"", global_salt) != PW_CHECK:
                raise SystemExit("Firefox primary password is set; cannot decrypt unattended")
            rows = cur.execute("SELECT a11,a102 FROM nssPrivate").fetchall()
        finally:
            conn.close()
    finally:
        tmp.unlink(missing_ok=True)

    for a11, a102 in rows:
        if a11 is not None and a102 == CKA_ID:
            return _decrypt_pbe(decoder.decode(a11), b"", global_salt)
    raise SystemExit("no nssPrivate key matching CKA_ID")


def _read_credential(profile: Path) -> tuple[str, str]:
    """Return (username, password) for the anyfile admin host. Never logged."""
    from pyasn1.codec.der import decoder

    logins = json.loads((profile / "logins.json").read_text(encoding="utf-8"))["logins"]
    entry = next(
        (l for l in logins if "admin.anyfile-notepad.semaan.ca" in str(l.get("hostname") or "")),
        None,
    )
    if entry is None:
        raise SystemExit("no saved login for admin.anyfile-notepad.semaan.ca")

    key = _read_key(profile)
    if len(key) == 32:
        do = lambda iv, ct: _des3(key[:24], iv, ct)  # noqa: E731
        block = 8
    elif len(key) == 48:
        do = lambda iv, ct: _aes(key[:32], iv, ct)  # noqa: E731
        block = 16
    else:
        raise SystemExit(f"unexpected NSS key length {len(key)}")

    from Crypto.Util.Padding import unpad

    def decode(field: str) -> bytes:
        seq = decoder.decode(base64.b64decode(entry[field]))[0]
        return unpad(do(seq[1][1].asOctets(), seq[2].asOctets()), block)

    return decode("encryptedUsername").decode(), decode("encryptedPassword").decode()


def _des3(key: bytes, iv: bytes, ct: bytes) -> bytes:
    from Crypto.Cipher import DES3

    return DES3.new(key, DES3.MODE_CBC, iv).decrypt(ct)


def _aes(key: bytes, iv: bytes, ct: bytes) -> bytes:
    from Crypto.Cipher import AES

    return AES.new(key, AES.MODE_CBC, iv).decrypt(ct)


# --------------------------------------------------------------------------
# subcommands
# --------------------------------------------------------------------------

# Operator-supplied Basic credentials for the admin host, tried BEFORE the
# Firefox decrypt (measured 2026-12-18: the NSS password-check fails on this
# box, so the pull could not run at all). Env first, then a local file OUTSIDE
# the git tree -- secrets never land in the repository. Firefox stays the
# interactive fallback when neither is present.
CRED_FILE = Path(os.environ.get("ANYFILE_CRED", r"C:\ProgramData\anyfile\credentials.json"))


def _read_credential_explicit() -> tuple[str, str] | None:
    """(user, password) from env or CRED_FILE; None when neither is set."""
    user, pw = os.environ.get("ANYFILE_USER"), os.environ.get("ANYFILE_PASS")
    if user and pw:
        return user, pw
    try:
        data = json.loads(CRED_FILE.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except Exception as e:  # a corrupt file must not silently skip the pull
        print(f"WARN cred file unreadable ({CRED_FILE}): {e}", file=sys.stderr)
        return None
    user, pw = str(data.get("user") or ""), str(data.get("pass") or "")
    return (user, pw) if user and pw else None


def cmd_pull(_args: argparse.Namespace) -> int:
    """Fetch the three tables and write the cache."""
    user, pw = _read_credential_explicit() or _read_credential(_firefox_profile())
    auth = base64.b64encode(f"{user}:{pw}".encode()).decode()
    # Drop the secret immediately; only the header string survives below.
    del pw

    out: dict = {"pulled_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    for path in ENDPOINTS:
        req = urllib.request.Request(
            API_BASE + path,
            headers={"Authorization": "Basic " + auth, "Accept": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                body = resp.read()
                code = resp.status
        except urllib.error.HTTPError as e:
            code, body = e.code, e.read()
        if code != 200:
            print(f"FAIL {path} -> HTTP {code}: {body[:200]!r}", file=sys.stderr)
            return 1
        out[path.strip("/")] = json.loads(body)
        print(f"ok {path} -> {len(out[path.strip('/')])} records")
    del auth

    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"wrote {CACHE}")
    return 0


def _load_cache() -> dict:
    if not CACHE.exists():
        raise SystemExit(f"no cache at {CACHE}; run: python {Path(__file__).name} pull")
    return json.loads(CACHE.read_text(encoding="utf-8"))


def _portal_mime() -> dict[str, str]:
    """Parse DAGFILE_MIME out of server.cjs (source of truth for serving)."""
    src = SERVER_CJS.read_text(encoding="utf-8", errors="replace")
    m = re.search(r"const DAGFILE_MIME = \{(.*?)\n\};", src, re.S)
    if not m:
        raise SystemExit(f"DAGFILE_MIME not found in {SERVER_CJS}")
    return dict(re.findall(r"'(\.[a-z0-9]+)':\s*'([^']+)'", m.group(1)))


def cmd_resolve(args: argparse.Namespace) -> int:
    """Answer content_type / ace_mode / display_name for an ext or path."""
    raw = args.target
    if raw.startswith("."):
        ext = raw.lower()
    else:
        # Path().suffix already includes the leading dot, so prefixing another
        # one yields "..py" and every lookup misses. Measured 2026-12-17.
        ext = Path(raw).suffix.lower() or ("." + raw.lower())

    cache = _load_cache()
    portal = _portal_mime()

    # ace_mode + label come from anyfile's extension join table
    sx = {r["id"]: r for r in cache.get("syntaxes", [])}
    ace, label = None, None
    for row in cache.get("extensions", []):
        if row.get("name", "").lower() == ext:
            s = sx.get(row.get("syntax_id"), {})
            ace, label = s.get("ace_js_mode"), s.get("display_name")
            break
    if ace is None:
        # Upstream has no row for this extension; fall back to ACE's own names.
        ace = FALLBACK_ACE.get(ext)

    content_type = REJECTED.get(ext) or portal.get(ext)
    origin = "rejected-upstream" if ext in REJECTED else ("portal" if content_type else "unknown")
    if content_type is None:
        content_type = "application/octet-stream"

    base = content_type.split(";")[0].strip()
    is_text = base.startswith("text/") or base in TEXTISH

    result = {
        "ext": ext,
        "content_type": content_type,
        "ace_mode": ace or "text",
        "display_name": label or ext.lstrip(".").upper(),
        "is_text": is_text,
        "origin": origin,
    }
    if args.json:
        print(json.dumps(result, ensure_ascii=False))
    else:
        print(f"{ext}")
        print(f"  content_type  {content_type}   [{origin}]")
        print(f"  ace_mode      {result['ace_mode']}")
        print(f"  display_name  {result['display_name']}")
        print(f"  is_text       {is_text}")
    return 0


def cmd_check(_args: argparse.Namespace) -> int:
    """Diff upstream extensions against the portal table."""
    cache = _load_cache()
    portal = _portal_mime()
    sx = {r["id"]: r for r in cache.get("syntaxes", [])}
    mt = {r["id"]: r["type_name"] for r in cache.get("mime_types", [])}

    missing, wrong = [], []
    for row in sorted(cache.get("extensions", []), key=lambda r: r["name"]):
        ext = row["name"]
        up = mt.get(row.get("mime_type_id"), "?")
        mode = sx.get(row.get("syntax_id"), {}).get("ace_js_mode", "?")
        if ext not in portal:
            missing.append((ext, up, mode))
        elif up == "*/*":
            # Upstream cannot serve this row. Show what we typed instead so the
            # correction stays visible rather than silently passing as "match".
            wrong.append((ext, up, portal[ext]))

    print(f"portal DAGFILE_MIME keys : {len(portal)}")
    print(f"upstream extensions      : {len(cache.get('extensions', []))}")
    print(f"missing from portal      : {len(missing)}")
    for ext, up, mode in missing:
        flag = "  <- REJECT (*/*)" if up == "*/*" else ""
        print(f"   {ext:<12} upstream={up:<34} ace={mode}{flag}")
    print(f"type mismatches          : {len(wrong)}")
    for ext, up, ours in wrong:
        print(f"   {ext:<12} upstream={up}  portal={ours}")
    print(f"\npulled_at: {cache.get('pulled_at')}")
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="anyfile_mime", description=__doc__.splitlines()[0])
    sub = p.add_subparsers(dest="cmd", required=True)

    sub.add_parser("pull", help="fetch tables from the anyfile admin API").set_defaults(fn=cmd_pull)

    r = sub.add_parser("resolve", help="content_type / ace_mode for an ext or path")
    r.add_argument("target", help="extension (.py) or path (dags/foo.py)")
    r.add_argument("--json", action="store_true", help="machine-readable output")
    r.set_defaults(fn=cmd_resolve)

    sub.add_parser("check", help="diff upstream vs DAGFILE_MIME").set_defaults(fn=cmd_check)

    args = p.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
