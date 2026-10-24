#!/usr/bin/env python3
"""Aggregate the Airflow run summaries from the Windows host into one reading.

Run from anywhere:  python3 ~/whatisthis/airflow_snap.py [--out snap/airflow_snapshot.json]

Why this exists
---------------
Two pages on this box - index.html and airflow.html - render an Airflow reading,
and for most of 2026-10-08 that reading had no producer. Measured, not guessed:

  - The file said `source: .../infinity_memory/airflow_health/summaries` and
    `run_count: 794`.
  - That directory holds 818 per-run .json files, one per run, written
    continuously by the DAGs; the newest was minutes old at the time.
  - The distinctive keys of the reading - run_count, durations_available,
    recent_failures - matched nothing in any of the 245 .py files on the Windows
    project, and nothing on this box except a reader.

So it had been aggregated once, by something that is not on either machine any
more, and it never refreshed. At the moment this was written it was 80 minutes
old and about two dozen runs behind, which is the failure this file removes: a
page showing a stale number next to a fresh timestamp.

What it will not do
-------------------
It reads summaries and counts them. It cannot see a run that produced no summary
file, and it cannot see how long any run took: a duration lives in Airflow's
metadata database on a unix socket inside WSL2, which this box cannot reach.
That is why `durations_available` is false and `why_no_durations` says so, rather
than the field being quietly absent - the same discipline as
`durations_available: false` on the reading itself.

`latest.json` is skipped on purpose. It is byte-identical to the newest
timestamped file, so counting it would double-count one run and the total would
drift from the number of runs by one for ever.
"""

from __future__ import annotations

import argparse
import collections
import datetime
import re
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import common as C  # noqa: E402

SUMMARY_DIR = C.WIN_ROOT + "\\infinity_memory\\airflow_health\\summaries"
DEFAULT_OUT = os.path.join(C.SNAP, "airflow_snapshot.json")
RECENT_FAILURES = 12
SKIP_NAMES = {"latest.json"}

WHY_NO_DURATIONS = (
    "A DAG run's own duration lives in Airflow's metadata database (postgres on a "
    "unix socket inside WSL) and in the Airflow REST API. Neither is reachable from "
    "this box: port 5432 answered on neither address when measured, and the portal "
    "that would carry the exec channel refuses connections. So every number here "
    "is a count and a time, never an elapsed time."
)


def collect(smbclient) -> list[dict]:
    """Every per-run summary, oldest to newest."""
    names = [n for n in smbclient.listdir(SUMMARY_DIR)
             if n.endswith(".json") and n not in SKIP_NAMES]
    rows = []
    transport: list[str] = []
    for n in names:
        try:
            raw = smbclient.open_file(SUMMARY_DIR + "\\" + n, "r").read()
        except Exception as exc:
            if getattr(exc, "errno", None) == 2:
                continue                      # vanished mid-read; it is gone, not broken
            transport.append("%s (%s)" % (n, type(exc).__name__))
            continue
        if isinstance(raw, bytes):
            raw = raw.decode("utf-8", "replace")
        try:
            rows.append(json.loads(raw))
        except ValueError as exc:
            transport.append("%s (%s)" % (n, type(exc).__name__))
    if transport:
        print("  %d file(s) could not be read: %s"
              % (len(transport), "; ".join(transport[:4])), file=sys.stderr)
    rows.sort(key=lambda r: str(r.get("generated") or ""))
    return rows


# ---------------------------------------------------------------- what broke
# A run count is not a result. 56 FAIL runs turned out to be 9 distinct causes,
# and one of them accounted for 34 of them and was still happening minutes after
# this was written. Reporting "56 failures" tells a reader nothing they can act
# on; reporting "one cause, 34 times, still happening, and here are the 7 DAG
# files it is holding up" is the difference between measuring and processing.
TS_RE = re.compile(r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?")
NUM_RE = re.compile(r"\b\d+\b")
# Capture to the semicolon or the end of the note, not to a full stop: the
# list is file names and every one of them contains ".py", so excluding "."
# stopped the match inside the first name and reported 1 file held up out of 7.
WORK_RE = re.compile(r"dag files waiting to be pushed:\s*([^;]+)")


def cause_of(run: dict) -> str:
    """One line describing why this run failed, with the noise normalised out.

    Two things have to come out or the grouping is useless. Timestamps, port
    numbers and HTTP codes vary run to run. And the list of DAG files waiting to
    be pushed is the *consequence* of the failure, not its cause - it changes
    whenever one file is pushed, so leaving it in put one cause into three
    buckets (34, 7 and 5) and the count of causes was really a count of file
    lists. That list is extracted separately into `holding_up`.
    """
    notes = [str(n) for n in (run.get("notes") or [])]
    if not notes:
        rows = run.get("rows") or {}
        bad = [k for k, v in rows.items() if "[FAIL]" in str(v)]
        return "row(s) failed: " + ", ".join(sorted(bad)) if bad else "(no notes)"
    t = " || ".join(sorted(notes))
    t = WORK_RE.sub("dag files waiting to be pushed: <list>", t)
    t = re.sub(r"^(localsync reports:|found:|warning:)\s*", "", t).strip()
    t = TS_RE.sub("<ts>", t)
    t = NUM_RE.sub("<n>", t)
    t = re.sub(r"\bHTTP \d{3}\b", lambda m: m.group(0).replace(" ", ""), t)
    return re.sub(r"\s+", " ", t).strip()[:220]


def findings(fails: list[dict], now: datetime.datetime) -> list[dict]:
    """Distinct causes, ranked, each with whether it is still happening."""
    groups: dict[str, list[dict]] = collections.defaultdict(list)
    for r in fails:
        groups[cause_of(r)].append(r)

    out = []
    for cause, runs in groups.items():
        stamps = sorted(str(r.get("generated") or "") for r in runs)
        dags = sorted({str(r.get("dag_id")) for r in runs})
        last = stamps[-1]
        try:
            last_dt = datetime.datetime.fromisoformat(last).replace(tzinfo=now.tzinfo)
            age = max(0, int((now - last_dt).total_seconds() // 60))
        except ValueError:
            age = None
        # "Still happening" is measured, not guessed: an open question is whether
        # a cause seen 4 minutes ago counts. It does, and it is labelled by age
        # rather than by a word.
        # Per note, not across all of them joined. The file list runs to the end
        # of its note and has no trailing semicolon, so searching the joined
        # text ran it on into the next note and pulled statuses like
        # "windows_airflow=unreachable" in as filenames.
        held = set()
        for r in runs:
            for note in (r.get("notes") or []):
                m = WORK_RE.search(str(note))
                if not m:
                    continue
                # Split on whitespace and commas only. An earlier version also
                # split on the full stop, which turned "health_check_dag.py"
                # into three tokens and left holding_up empty - 0 files reported
                # while 7 were stuck.
                for token in m.group(1).replace(",", " ").split():
                    token = token.strip(" ;")
                    # Only things that look like file names are work items. A
                    # token that does not is prose that leaked in.
                    if re.search(r"\.(py|ps1|sh|json|html)$", token):
                        held.add(token)
        held = sorted(held)
        out.append({
            "cause": cause,
            "occurrences": len(runs),
            "dags": dags,
            "first": stamps[0],
            "last": last,
            "minutes_since_last": age,
            "holding_up": held,
        })
    out.sort(key=lambda f: (-f["occurrences"], f["last"]))
    total = sum(f["occurrences"] for f in out) or 1
    for f in out:
        f["share_pct"] = round(100.0 * f["occurrences"] / total, 1)
    return out


def aggregate(rows: list[dict]) -> dict:
    now = C.now()
    totals = {"PASS": 0, "WARN": 0, "FAIL": 0}
    dags: dict[str, dict] = {}
    failures: list[dict] = []

    for r in rows:
        overall = str(r.get("overall") or "?").upper()
        totals[overall] = totals.get(overall, 0) + 1
        dag_id = str(r.get("dag_id") or "(no dag_id)")
        gen = str(r.get("generated") or "")
        d = dags.get(dag_id)
        if d is None:
            d = dags[dag_id] = {"dag_id": dag_id, "runs": 0, "PASS": 0, "WARN": 0,
                                "FAIL": 0, "first": gen, "last": gen}
        d["runs"] += 1
        d[overall] = d.get(overall, 0) + 1
        d["last"] = gen
        if overall == "FAIL":
            failures.append({"generated": gen, "dag_id": dag_id, "overall": overall,
                             "headline": r.get("headline", ""),
                             "notes": (r.get("notes") or [])[:3]})
            d["last_overall"] = overall
            d["last_headline"] = r.get("headline", "")
            d["last_rows"] = r.get("rows", {})

    out_dags = []
    for d in dags.values():
        d["first"] = d.get("first", "")
        try:
            last = datetime.datetime.fromisoformat(str(d["last"]))
            if last.tzinfo is None:
                # These stamps are written by the DAGs with no offset, and they
                # are local (+07): a run stamped 07:40 was four minutes ago, not
                # seven hours in the future. Assuming UTC printed minutes_since_last
                # of -419, which is what a timezone guessed wrong looks like.
                last = last.replace(tzinfo=now.tzinfo)
            d["minutes_since_last"] = max(0, int(
                (now - last.astimezone(now.tzinfo)).total_seconds() // 60))
        except ValueError:
            d["minutes_since_last"] = None
        out_dags.append(d)
    out_dags.sort(key=lambda d: -d["runs"])

    return {
        "read_at": now.isoformat(),
        "source": SUMMARY_DIR,
        "producer": "python3 ~/whatisthis/airflow_snap.py",
        "run_count": len(rows),
        "totals": totals,
        "dags": out_dags,
        "recent_failures": failures[-RECENT_FAILURES:],
        "findings": findings([r for r in rows
                              if str(r.get("overall") or "").upper() == "FAIL"], now),
        "finding_summary": (
            "%d failure(s) across %d distinct cause(s). The count is not the result; "
            "the cause list is." % (sum(1 for r in rows
                                       if str(r.get("overall") or "").upper() == "FAIL"),
                                    len({cause_of(r) for r in rows
                                         if str(r.get("overall") or "").upper() == "FAIL"}))),
        "durations_available": False,
        "why_no_durations": WHY_NO_DURATIONS,
        "skip_note": ("latest.json is excluded because it is a copy of the newest "
                      "timestamped file; counting it would double-count one run"),
    }


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "airflow snapshot").splitlines()[0])
    ap.add_argument("--out", default=DEFAULT_OUT)
    args = ap.parse_args(argv)

    smbclient, err = C.smb_session()
    if smbclient is None:
        print("cannot reach the Windows host: %s" % err, file=sys.stderr)
        print("The reading is not refreshed. Whatever is in %s is now stale, and "
              "this is said rather than leaving an old file looking current."
              % args.out, file=sys.stderr)
        return 1
    try:
        rows = collect(smbclient)
    except Exception as exc:
        print("cannot list %s: %s: %s" % (SUMMARY_DIR, type(exc).__name__, exc),
              file=sys.stderr)
        return 1
    if not rows:
        print("no summary files under %s — nothing was written, and the old file "
              "was left alone rather than replaced by an empty one." % SUMMARY_DIR,
              file=sys.stderr)
        return 1

    payload = aggregate(rows)
    p = C.write_snapshot(os.path.basename(args.out), payload) \
        if os.path.dirname(args.out) == C.SNAP else args.out
    if p == args.out:
        os.makedirs(os.path.dirname(args.out), exist_ok=True)
        with open(p, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, indent=2, ensure_ascii=False, default=str)

    t = payload["totals"]
    print("  %s  %d b" % (os.path.relpath(p, HERE), os.path.getsize(p)))
    print("  %d run(s): %d PASS, %d WARN, %d FAIL across %d DAG(s); newest %s min ago"
          % (payload["run_count"], t.get("PASS", 0), t.get("WARN", 0), t.get("FAIL", 0),
             len(payload["dags"]),
             min((d["minutes_since_last"] for d in payload["dags"]
                  if d["minutes_since_last"] is not None), default="?")))
    print("")
    print("  %s" % payload["finding_summary"])
    for f in payload["findings"][:5]:
        age = "%s min ago" % f["minutes_since_last"] if f["minutes_since_last"] is not None else "unknown"
        held = ("  holding up: " + ", ".join(f["holding_up"])) if f["holding_up"] else ""
        print("   %3d x %5.1f%%  last %-14s %s%s"
              % (f["occurrences"], f["share_pct"], age, f["cause"][:96], held))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))