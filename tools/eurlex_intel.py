#!/usr/bin/env python3
"""EUR-Lex intelligence layer, shared by the agent CLI and the four DAGs.

The four EUR-Lex DAGs (eurlex_ai_act, eurlex_gdpr, eurlex_search_ai,
eurlex_search_data) each used to call ``eurlex_search.py`` directly and then
re-implement their own verdict rules. This module is the single place that:

  * watches a CELEX id against a saved baseline and reports drift,
  * scans search terms and reports only NEW legal acts since the last run,
  * writes a shared ledger under infinity_memory/airflow_health/eu_intel/ so
    every other DAG and the agent can read the same facts,
  * returns one consistent PASS / WARN / FAIL payload.

It is deliberately standalone: no Airflow import, no network of its own.
All EUR-Lex traffic still goes through the sibling ``eurlex_search.py``, which
holds the SPARQL endpoint, the rate-limit handling and the retry policy.

CLI examples (the agent calls exactly these):

    python3 eurlex_intel.py watch 32024R1689 --label ai_act --json
    python3 eurlex_intel.py scan "artificial intelligence" "AI regulation" --json
    python3 eurlex_intel.py brief --json

Exit codes: 0 = PASS, 1 = WARN, 2 = FAIL, 3 = transport/tool error.
"""
from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
SEARCH = HERE / "eurlex_search.py"
PROJECT_ROOT = HERE.parent
STATE_DIR = PROJECT_ROOT / "infinity_memory" / "airflow_health" / "eu_intel"
LEDGER = STATE_DIR / "ledger.json"

PASS, WARN, FAIL = "PASS", "WARN", "FAIL"
DEFAULT_ZONE = "eu_core"
DEFAULT_TITLE_LANGS = ("ENG", "FRA", "DEU")
TH_TITLE_FALLBACK = {
    "32016R0679": "ระเบียบว่าด้วยการคุ้มครองข้อมูลทั่วไป (GDPR)",
}
WATCH = {
    "ai_act": {"celex": "32024R1689", "zone": "eu_core", "expect_in_force": True,
               "expect_eli": "http://data.europa.eu/eli/reg/2024/1689/oj"},
    "gdpr": {"celex": "32016R0679", "zone": "eu_core", "expect_in_force": True,
             "expect_eli": "http://data.europa.eu/eli/reg/2016/679/oj",
             "expect_entry": ["2016-05-24", "2018-05-25"],
             "expect_end": "9999-12-31"},
}
SCAN = {
    "search_ai": ["artificial intelligence", "AI regulation", "machine learning",
                  "algorithmic transparency"],
    "search_data": ["data protection", "personal data", "privacy", "ePrivacy",
                    "data subject", "data processing"],
}


def _now():
    return datetime.datetime.now().isoformat(timespec="seconds")


def _read_json(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write_json(path, obj):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=path.name + ".", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, indent=2)
            f.write("\n")
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def _call(*args, timeout=75):
    """One read-only call to the sibling search tool. Returns (payload, error)."""
    if not SEARCH.exists():
        return None, "eurlex_search.py missing at %s" % SEARCH
    cmd = [sys.executable, str(SEARCH), "--json", *[str(a) for a in args]]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return None, "eurlex_search timeout after %ss" % timeout
    except Exception as exc:  # noqa: BLE001 - CLI boundary
        return None, "%s: %s" % (type(exc).__name__, exc)
    if r.returncode not in (0, 3):  # 3 = CELEX legitimately not found
        return None, "eurlex_search exit %d: %s" % (r.returncode, (r.stderr or "")[:300])
    try:
        return json.loads(r.stdout), None
    except ValueError as exc:
        return None, "bad JSON from eurlex_search: %s" % exc


def _verdict(overall, headline, rows, notes=None, **extra):
    return {"dag_id": "eurlex_intel", "overall": overall, "headline": headline,
            "rows": {str(k): str(v) for k, v in rows.items()},
            "notes": list(notes or []), "generated": _now(), **extra}


def _publish(kind, payload):
    """Write the shared ledger + a per-kind snapshot, so any DAG/agent reads it."""
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    _write_json(STATE_DIR / (kind + ".json"), payload)
    ledger = _read_json(LEDGER, {})
    ledger[kind] = payload
    ledger["updated"] = _now()
    _write_json(LEDGER, ledger)


def watch(celex, label=None, zone=DEFAULT_ZONE, expect=None, publish=True,
          langs=DEFAULT_TITLE_LANGS):
    """Resolve one CELEX, compare against the saved baseline, return a verdict."""
    key = label or celex
    spec = dict(WATCH.get(key, {}))
    if expect:
        spec.update(expect)
    zone = spec.get("zone", zone)
    data, error = _call("multilookup", celex, "--zones", zone)
    if error:
        v = _verdict(FAIL, "EUR-Lex lookup failed", {"celex": celex, "error": error})
    elif not data or not data.get("found"):
        v = _verdict(FAIL, "CELEX not found in EUR-Lex", {"celex": celex})
    else:
        reasons = []
        actual = {
            "in_force": data.get("in_force"),
            "eli": data.get("eli"),
            "entry_into_force": data.get("entry_into_force"),
            "end_of_validity": data.get("end_of_validity"),
        }
        for field in ("in_force", "eli", "entry_into_force", "end_of_validity"):
            exp_key = "expect_" + {"in_force": "in_force", "eli": "eli",
                                   "entry_into_force": "entry",
                                   "end_of_validity": "end"}[field]
            if exp_key in spec and actual[field] != spec[exp_key]:
                reasons.append("%s: expected %s, got %s" % (field, spec[exp_key], actual[field]))
        titles = data.get("titles", {})
        missing = [l for l in langs if l not in titles]
        if missing:
            reasons.append("missing titles: " + ", ".join(missing))
        th = titles.get("THA") or TH_TITLE_FALLBACK.get(celex, "")
        baseline = _read_json(STATE_DIR / ("baseline-" + key + ".json"), {})
        drift = []
        if baseline:
            for field in ("in_force", "eli", "entry_into_force", "end_of_validity"):
                if field in baseline and baseline[field] != actual[field]:
                    drift.append("%s: %s -> %s" % (field, baseline[field], actual[field]))
        if drift:
            reasons.extend("BASELINE DRIFT " + d for d in drift)
        overall = PASS if not reasons else WARN
        v = _verdict(
            overall,
            "; ".join(reasons) if reasons else "%s status unchanged" % key,
            {"celex": celex, "zone": zone, "title_th": th,
             "title_th_source": "eurlex" if "THA" in titles else ("local-fallback" if th else "none"),
             "titles": titles, "actual": actual, "baseline_drift": drift or "none"},
            notes=reasons, celex=celex, label=key, data=data,
        )
        if not baseline or drift:
            _write_json(STATE_DIR / ("baseline-" + key + ".json"),
                        {"celex": celex, "generated": _now(), **actual})
    v["mode"] = "watch"
    if publish:
        _publish("watch-" + key, v)
    return v


def scan(terms, label="scan", limit=20, publish=True):
    """Search terms, remember seen CELEX ids, return only newly seen acts."""
    results = {}
    errors = []
    for term in terms:
        data, error = _call("search", term, "--limit", str(limit))
        if error:
            errors.append("%s: %s" % (term, error))
            results[term] = {"error": error}
        else:
            results[term] = data or []
    seen_path = STATE_DIR / ("seen-" + label + ".json")
    seen = set(_read_json(seen_path, {}).get("celex", []))
    new = []
    for term, rows in results.items():
        if isinstance(rows, list):
            for row in rows:
                c = row.get("celex")
                if c and c not in seen:
                    new.append({"term": term, "celex": c, "title": row.get("title", "")})
                    seen.add(c)
    total = sum(len(r) for r in results.values() if isinstance(r, list))
    if errors and len(errors) == len(terms):
        overall = FAIL
    elif errors or not total:
        overall = WARN
    else:
        overall = PASS
    v = _verdict(
        overall,
        "%d result(s), %d new CELEX across %d/%d term(s)" %
        (total, len(new), len(terms) - len(errors), len(terms)),
        {"total": total, "new": len(new), "failed_terms": ", ".join(errors) or "none",
         "new_acts": ", ".join(x["celex"] for x in new[:12]) or "none"},
        notes=["new: " + x["celex"] + " " + x["title"][:70] for x in new[:8]] + errors,
        searches=results, new_acts=new,
    )
    v["mode"] = "scan"
    if publish:
        _write_json(seen_path, {"celex": sorted(seen), "generated": _now()})
        _publish("scan-" + label, v)
    return v


def brief(publish=True):
    """All configured watches and scans in one pass - the agent's one-call view."""
    parts = {}
    for label, spec in WATCH.items():
        parts["watch-" + label] = watch(spec["celex"], label=label, publish=publish)
    for label, terms in SCAN.items():
        parts["scan-" + label] = scan(terms, label=label, publish=publish)
    rank = {PASS: 0, WARN: 1, FAIL: 2}
    overall = max((p["overall"] for p in parts.values()), key=lambda x: rank[x])
    v = _verdict(overall, "%d sources checked" % len(parts),
                 {k: p["overall"] for k, p in parts.items()},
                 notes=[k + ": " + p["headline"] for k, p in parts.items()],
                 sources=parts)
    v["mode"] = "brief"
    if publish:
        _publish("brief", v)
    return v


def main(argv=None):
    p = argparse.ArgumentParser(prog="eurlex_intel",
                                description="EUR-Lex watch/scan with baseline + new-act detection")
    p.add_argument("--json", action="store_true", help="emit JSON (output is always JSON)")
    sub = p.add_subparsers(dest="cmd", required=True)
    # --json is accepted before or after the subcommand: output is always JSON,
    # so this only exists so both calling conventions (agent CLI and DAG) work.
    def _accept_json(sp):
        sp.add_argument("--json", action="store_true", help=argparse.SUPPRESS)
        return sp
    w = _accept_json(sub.add_parser("watch", help="watch one CELEX against its baseline"))
    w.add_argument("celex")
    w.add_argument("--label", help="watch label (ai_act, gdpr, ...)")
    w.add_argument("--zones", default=DEFAULT_ZONE)
    w.add_argument("--no-publish", action="store_true")
    s = _accept_json(sub.add_parser("scan", help="scan terms for new CELEX ids"))
    s.add_argument("terms", nargs="+")
    s.add_argument("--label", default="scan")
    s.add_argument("--limit", type=int, default=20)
    s.add_argument("--no-publish", action="store_true")
    b = _accept_json(sub.add_parser("brief", help="run every configured watch and scan"))
    b.add_argument("--no-publish", action="store_true")
    a = p.parse_args(argv)

    try:
        if a.cmd == "watch":
            v = watch(a.celex, label=a.label, zone=a.zones, publish=not a.no_publish)
        elif a.cmd == "scan":
            v = scan(a.terms, label=a.label, limit=a.limit, publish=not a.no_publish)
        else:
            v = brief(publish=not a.no_publish)
    except Exception as exc:  # noqa: BLE001 - CLI boundary
        v = _verdict(FAIL, "internal error", {"error": "%s: %s" % (type(exc).__name__, exc)})

    json.dump(v, sys.stdout, ensure_ascii=False, indent=2, default=str)
    sys.stdout.write("\n")
    return {PASS: 0, WARN: 1, FAIL: 2}[v["overall"]]


if __name__ == "__main__":
    sys.exit(main())
