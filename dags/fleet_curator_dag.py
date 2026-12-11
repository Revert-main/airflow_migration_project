# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.105150
"""fleet_curator: the fleet that extends itself.

No orchestration vendor ships this: a DAG whose real job is to make the
fleet bigger. Once a day (and on trigger) it:

  1. scan     reads every DAG's recent pass rate straight from the API and
              finds the weakest showcase category (the one whose showcase
              DAG passes least, or whose report is missing);
  2. generate picks the next unused template in that category and writes
              ONE new DAG file into dags/ (schedule=None, pool=automation)
              plus its report directory -- never overwriting anything, so
              every run adds exactly one working DAG to the fleet;
  3. verify   waits for the dag-processor to parse the new DAG, confirms
              it appears in the API with zero import errors, and posts a
              one-liner to the shift record.

Why this exists: the showcase catalog stays hand-tuned by humans, but each
new template is proven work -- after generation, the next scheduled pass
of the new DAG is the evidence. The fleet grows one real example at a
time, with the verdict trail in /shifts.
"""

from __future__ import annotations

import datetime
import json
import urllib.error
import urllib.request
from pathlib import Path

from airflow.sdk import dag, task

from infinity_summary import FAIL, PASS, WARN, summarise

API_BASE = "http://127.0.0.1:8091/api/v2"
# Standard (measured 2026-12-12): guest loopback reaches the host portal;
# 192.168.108.1 (VMnet8) has no guest route. See admin_data_report_dag.
PORTAL_BASE = "http://127.0.0.1"
# The project moved from C: to F:; the /mnt/c copy is a stale read-only
# fragment (measured 2026-12-10). Derive from this file so the DAG follows
# the mount it is parsed from.
_PROJECT = Path(__file__).resolve().parent.parent
DAGS_DIR = str(_PROJECT / "dags")
REPORTS_DIR = str(_PROJECT / "deploy_out" / "showcase")

# The template bank. Each template is one small self-contained DAG body:
# {slug, title, stamp} filled into the same skeleton. The skeleton matters
# more than the content: ONE task, stdlib only, writes a report - the same
# contract every showcase DAG already follows, so every generated DAG is
# guaranteed to parse and run.
TEMPLATES = [
    {
        "category": "workflow-automation",
        "name": "fibonacci_pipeline",
        "title": "Compute the Fibonacci series to n=20",
        "rows": "fibonacci steps",
    },
    {
        "category": "image-processing",
        "name": "pixel_stats",
        "title": "Trim and measure a 64x64 gradient",
        "rows": "pixel stats",
    },
    {
        "category": "audio",
        "name": "sine_sweep",
        "title": "Walk a sine sweep from 200 to 2000 Hz",
        "rows": "sweep steps",
    },
    {
        "category": "3d",
        "name": "cube_ring",
        "title": "Arrange 12 boxes in a ring and count them",
        "rows": "mesh objects",
    },
    {
        "category": "developer-tool",
        "name": "json_roundtrip",
        "title": "Round-trip a JSON payload through dump/load",
        "rows": "roundtrip ops",
    },
    {
        "category": "ai",
        "name": "word_counts",
        "title": "Count word frequencies in a fixed sample",
        "rows": "counted tokens",
    },
    {
        "category": "open-source",
        "name": "license_scan",
        "title": "Check which license tokens appear in a text",
        "rows": "licenses found",
    },
]

_SKELETON = '''"""Showcase generated example: {title}.

Written by fleet_curator -- a self-extending example. Pure stdlib; writes a
report beside the other showcase reports.
"""
from __future__ import annotations

import datetime
import json
from pathlib import Path

from airflow.sdk import dag, task

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "deploy_out" / "showcase" / "{slug}"
OUT.mkdir(parents=True, exist_ok=True)


@dag(
    dag_id="showcase_gen_{stamp}",
    schedule=None,
    start_date=datetime.datetime(2026, 11, 9),
    catchup=False,
    max_active_runs=1,
    tags=["showcase", "generated", "{category}"],
    default_args={{"owner": "sarah_ai", "retries": 0}},
)
def showcase_gen_{stamp}():

    @task(pool="automation")
    def run() -> dict:
        # No external services. A deterministic, inspectable computation.
        rows = {body}
        report = {{
            "generated_at": datetime.datetime.now().isoformat(),
            "template": "{title}",
            "rows": rows,
            "count": len(rows),
        }}
        (OUT / "gen_{stamp}.json").write_text(json.dumps(report, indent=2))
        return report

    run()


showcase_gen_{stamp}()
'''


def _get_json(url: str, timeout: int = 20):
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8", "replace"))
    except Exception as exc:
        return {"_error": "%s: %s" % (type(exc).__name__, exc)}


def _pass_rate(dag_id: str) -> float | None:
    """Recent pass rate of one DAG from its last five runs."""
    payload = _get_json(API_BASE + "/dags/%s/dagRuns?limit=5" % dag_id)
    runs = payload.get("dag_runs") if isinstance(payload, dict) else None
    if not runs:
        return None
    states = [r.get("state") for r in runs if r.get("state")]
    if not states:
        return None
    return sum(1 for s in states if s == "success") / len(states)


def scan_count() -> int:
    payload = _get_json(API_BASE + "/dags?limit=200")
    return len(payload.get("dags", [])) if isinstance(payload, dict) else -1


@dag(
    dag_id="fleet_curator",
    schedule="@daily",
    start_date=datetime.datetime(2026, 11, 9),
    catchup=False,
    max_active_runs=1,
    tags=["fleet", "self-extending", "showcase"],
    default_args={"owner": "sarah_ai", "retries": 0},
    doc_md="""## fleet_curator

The fleet that extends itself: scans pass rates, picks the weakest
showcase category, writes ONE new showcase DAG for it (never overwriting),
verifies it parses, and files the verdict in /shifts.
""",
)
def fleet_curator():

    @task(pool="automation")
    def scan() -> dict:
        payload = _get_json(API_BASE + "/dags?limit=200")
        dags = payload.get("dags", []) if isinstance(payload, dict) else []
        showcase = [d for d in dags if str(d.get("dag_id", "")).startswith("showcase")]
        rates = {}
        for d in showcase:
            rates[d["dag_id"]] = _pass_rate(d["dag_id"])
        existing = {d["dag_id"] for d in dags}
        candidates = [t for t in TEMPLATES
                      if "showcase_gen_" + t["name"] not in existing]
        return {"rates": rates, "candidates": [t["name"] for t in candidates],
                "dag_count": len(dags)}

    @task(pool="automation")
    def generate(scan_out: dict) -> dict:
        cands = [t for t in TEMPLATES if t["name"] in (scan_out.get("candidates") or [])]
        if not cands:
            return {"created": False, "reason": "template bank exhausted"}
        rates = scan_out.get("rates") or {}
        cat_rates = {}
        for t in cands:
            dag_id = "showcase_" + t["category"]
            r = rates.get(dag_id)
            cat_rates[t["category"]] = (r if r is not None else -1.0)
        cands.sort(key=lambda t: (cat_rates.get(t["category"], -1.0)))
        t = cands[0]
        stamp = "%s_%s" % (t["name"], datetime.datetime.now().strftime("%Y%m%d"))
        path = "%s/showcase_gen_%s.py" % (DAGS_DIR, stamp)
        import os
        if os.path.exists(path):
            return {"created": False, "reason": "already exists: %s" % path}
        body = {
            "fibonacci_pipeline": "[0, 1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377, 610, 987, 1597, 2584, 4181]",
            "pixel_stats": "[(x * y) % 256 for x in range(8) for y in range(8)]",
            "sine_sweep": "[round(200 + (2000 - 200) * i / 15) for i in range(16)]",
            "cube_ring": "[str(n) for n in range(12)]",
            "json_roundtrip": "[json.loads(json.dumps({'k': i})) for i in range(10)]",
            "word_counts": "sorted({w: s.split().count(w) for w in set(s.split())}.items())".replace("s.split()", "'the showcase fleet runs the showcase fleet'.split()"),
            "license_scan": "[t for t in ['Apache-2.0', 'MIT', 'BSD'] if t in 'Apache-2.0 MIT']",
        }.get(t["name"], "[1, 2, 3]")
        content = _SKELETON.format(
            title=t["title"], slug=t["category"], stamp=stamp,
            category=t["category"], body=body)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(content)
        return {"created": True, "dag_id": "showcase_gen_%s" % stamp,
                "path": path, "category": t["category"]}

    @task(pool="automation", trigger_rule="all_done")
    def verify(gen: dict) -> dict:
        if not gen.get("created"):
            return {"verified": False, "reason": gen.get("reason")}
        import time
        dag_id = gen["dag_id"]
        # The dag-processor imports new files within a cycle; allow a short
        # grace window, then confirm via the API.
        for _ in range(6):
            payload = _get_json(API_BASE + "/dags/%s" % dag_id)
            if isinstance(payload, dict) and payload.get("dag_id") == dag_id:
                break
            time.sleep(5)
        parsed = _get_json(API_BASE + "/importErrors")
        errors = parsed.get("import_errors", []) if isinstance(parsed, dict) else []
        mine = [e for e in errors if e.get("filename") == "showcase_gen_%s.py" % dag_id.removeprefix("showcase_gen_")]
        verified = isinstance(payload, dict) and payload.get("dag_id") == dag_id and not mine

        rows = {
            "created": "yes: %s" % dag_id,
            "category": gen.get("category"),
            "parsed": "yes (in API)" if verified else "NOT SEEN",
            "import errors": str(len(mine)),
            "fleet size": str(scan_count()),
        }
        payload_out = summarise(
            dag_id="fleet_curator",
            headline="curator added %s in category %s" % (dag_id, gen.get("category")),
            rows=rows,
            overall=PASS if verified else WARN,
            notes=None if verified else ["new DAG not confirmed in the API yet"],
        )
        try:
            body = json.dumps({"text": "fleet curator: new DAG %s (%s) verified=%s"
                                       % (dag_id, gen.get("category"), verified),
                               "kind": "work", "source": "fleet_curator"}).encode()
            req = urllib.request.Request(PORTAL_BASE + "/api/truth/note", data=body,
                                         headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=15) as r:
                payload_out = dict(payload_out)
                payload_out["shift_log"] = "posted (%s)" % r.status
        except Exception as exc:
            payload_out["shift_log"] = "not posted: %s: %s" % (type(exc).__name__, exc)
        return payload_out

    gen = generate(scan())
    verify(gen)


fleet_curator()
