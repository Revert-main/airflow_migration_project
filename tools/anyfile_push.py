"""anyfile push: contribute the portal's curated TEXT/CODE extensions back to
the anyfile-notepad admin API (https://api.anyfile-notepad.semaan.ca).

The plan lives in data/anyfile_push_plan.json (add-only, binary/media rows
excluded on purpose). Credentials come from C:\\ProgramData\\anyfile\\credentials.json
(or ANYFILE_USER / ANYFILE_PASS); they are never printed.

Rules:
  * ADD-ONLY: existing rows are never modified or deleted; every POST must
    answer 201 or the run reports an error and exits non-zero.
  * A fresh GET of each table is taken first, so a re-run after a partial
    push only creates what is still missing.
  * When the plan's status.state is "blocked" the run refuses to start until
    --force is given (the 2026-12-18 401 block; see the plan file).
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLAN_FILE = ROOT / "data" / "anyfile_push_plan.json"
API = "https://api.anyfile-notepad.semaan.ca"
CRED_FILE = Path(os.environ.get("ANYFILE_CRED", r"C:\ProgramData\anyfile\credentials.json"))


def _credentials() -> tuple[str, str]:
    user, pw = os.environ.get("ANYFILE_USER"), os.environ.get("ANYFILE_PASS")
    if user and pw:
        return user, pw
    if CRED_FILE.exists():
        data = json.loads(CRED_FILE.read_text(encoding="utf-8"))
        user, pw = str(data.get("user") or ""), str(data.get("pass") or "")
        if user and pw:
            return user, pw
    raise SystemExit(f"no credentials: set ANYFILE_USER/ANYFILE_PASS or write {CRED_FILE}")


AUTH = None  # built in main()


def req(method: str, path: str, payload: dict | None = None):
    data = json.dumps(payload).encode() if payload is not None else None
    r = urllib.request.Request(
        API + path, data=data, method=method,
        headers={"Authorization": AUTH, "Content-Type": "application/json",
                 "Accept": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=25) as resp:
            raw = resp.read()
            return resp.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"raw": raw[:300].decode("utf-8", "replace")}


def main() -> int:
    global AUTH
    plan_doc = json.loads(PLAN_FILE.read_text(encoding="utf-8"))
    plan = plan_doc["plan"]
    identity = plan_doc.get("identity", "whatisthis@sara.com")
    status = plan_doc.get("status", {})
    ap = argparse.ArgumentParser(prog="anyfile_push", description=__doc__.splitlines()[0])
    ap.add_argument("--force", action="store_true",
                    help="run even though status.state says blocked")
    args = ap.parse_args()

    if status.get("state") == "blocked" and not args.force:
        print(f"refusing: plan status is blocked ({status.get('reason', 'see file')})")
        print("pass --force once valid write credentials exist")
        return 2

    AUTH = "Basic " + base64.b64encode(":".join(_credentials()).encode()).decode()

    _, mts = req("GET", "/mime_types")
    _, sxs = req("GET", "/syntaxes")
    _, exts = req("GET", "/extensions")
    if not (isinstance(mts, list) and isinstance(sxs, list) and isinstance(exts, list)):
        print(f"GET failed: {mts!r} {sxs!r} {exts!r}")
        return 1
    print(f"before: mime_types={len(mts)} syntaxes={len(sxs)} extensions={len(exts)}")

    by_type = {m["type_name"]: m["id"] for m in mts}
    by_ace = {s["ace_js_mode"]: s["id"] for s in sxs}
    have_ext = {e["name"] for e in exts}

    created = {"mime_types": [], "syntaxes": [], "extensions": []}
    errors: list[str] = []

    for ext, spec in sorted(plan.items()):
        base = spec["content_type"]
        if base in by_type:
            continue
        st, out = req("POST", "/mime_types",
                      {"type_name": base, "discovered_by": identity, "integrated": "True"})
        if st == 201 and isinstance(out, dict) and out.get("id"):
            by_type[base] = out["id"]
            created["mime_types"].append(base)
            print(f"  + mime_type {base}")
        else:
            errors.append(f"mime_type {base}: HTTP {st} {json.dumps(out)[:200]}")

    for ext, spec in sorted(plan.items()):
        ace = spec["ace"]
        if ace in by_ace:
            continue
        st, out = req("POST", "/syntaxes",
                      {"ace_js_mode": ace, "display_name": ace.capitalize()})
        if st == 201 and isinstance(out, dict) and out.get("id"):
            by_ace[ace] = out["id"]
            created["syntaxes"].append(ace)
            print(f"  + syntax {ace}")
        else:
            errors.append(f"syntax {ace}: HTTP {st} {json.dumps(out)[:200]}")

    for ext, spec in sorted(plan.items()):
        if ext in have_ext:
            print(f"  = {ext} already present, skipped")
            continue
        base, ace = spec["content_type"], spec["ace"]
        if base not in by_type or ace not in by_ace:
            errors.append(f"{ext}: unresolved ids (type={base} ace={ace})")
            continue
        st, out = req("POST", "/extensions",
                      {"name": ext, "mime_type_id": by_type[base],
                       "syntax_id": by_ace[ace]})
        if st == 201 and isinstance(out, dict) and out.get("id"):
            created["extensions"].append(ext)
            print(f"  + extension {ext} -> {base} / {ace}")
        else:
            errors.append(f"extension {ext}: HTTP {st} {json.dumps(out)[:200]}")

    _, mts2 = req("GET", "/mime_types")
    _, sxs2 = req("GET", "/syntaxes")
    _, exts2 = req("GET", "/extensions")
    print(f"after:  mime_types={len(mts2)} syntaxes={len(sxs2)} extensions={len(exts2)}")
    print(f"created: {len(created['mime_types'])} mime types, "
          f"{len(created['syntaxes'])} syntaxes, {len(created['extensions'])} extensions")
    if errors:
        print("ERRORS:")
        for e in errors:
            print("  " + e)
        return 1
    print("OK: all creates answered 201")
    return 0


if __name__ == "__main__":
    sys.exit(main())
