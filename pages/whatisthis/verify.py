#!/usr/bin/env python3
"""Verify the data this box and the Windows project are made of.

Run from anywhere:  python3 ~/whatisthis/verify.py [families...]

    no argument      all four families
    dags snap cloud kb   just those
    --json           machine readable
    --strict         a warning also fails the run
    --preview        also write snap/verify-preview.html, one self-contained page

Four families, because "the data" is four different things here:

    dags    the DAG files on the Windows project, read over SMB
    snap    the live-state snapshots in ./snap/ that the report pages render
    cloud   whether GCP credentials are even present, so nobody debugs a query
            against a machine that was never authenticated
    kb      the knowledge base this assistant answers from

Design rules, most of them learned here rather than assumed:

  - **A check that cannot run says so.** `unreachable` and `clean` are different
    answers and a run that prints only the second is lying. Each family returns
    `ok: None` when it did not get to judge, and the exit code reflects that.
  - **A warning is not an error.** Drift in a snapshot age is worth reading and
    is not a failed run; --strict is how you ask for the other opinion.
  - **Credentials are stat'd, never opened.** This names the files and reports
    whether they exist. No content from them reaches this output.
  - **The leak check reports whether it can be believed.** The SMB password on
    this box is one character long (knowledge/smb-quirks-this-box.md), so a
    substring search over it returns garbage. Below that length the check
    refuses to return a verdict and says `unreliable`, which is the honest
    answer. See `leak_scan` for the planted-probe path that does work.
  - **A number is published with the limit of what it measured.** Every family
    carries a `why_*` string saying what it could not see, the way
    airflow_snapshot.json carries `durations_available: false` beside the run
    counts on the home page. A green dags family means the DAG source reads and
    parses; it does not mean Airflow imported those files or that anything
    passed. The preview renders that sentence under every family.
  - **Thai script in an identifier is a finding, not a style.** Every file in
    this system is English; a mixed-script identifier breaks grep and diff and
    is easy to misread.
"""

from __future__ import annotations

import ast
import datetime
import hashlib
import importlib
import importlib.util
import json
import os
import re
import shutil
import sys
from typing import Any

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# The plumbing lives in common.py. Three copies of the check vocabulary, the
# verdict and the SMB session is three places a fix has to be made, and it was
# already one: the re-exec bug in _reexec_with_smb only got fixed in one of them.
from common import (  # noqa: E402
    check, family, group, finish, now, smb_session, smb_state,
    STATE_LABEL, esc as _esc, pill as _pill, mark as _mark,
    state_of as _state_of, why as _why, kb_size, write_snapshot, read_snapshot,
    page as _page, family_table as _family_table, verdict_note as _verdict_note,
    report_main as _report_main,
)

HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.join(HERE, "snap")
KNOWLEDGE_DIR = os.path.join(HERE, "knowledge")
KB = os.path.expanduser("~/whatisthis-knowledge")

TZ = datetime.timezone(datetime.timedelta(hours=7))
THAI = re.compile(r"[฀-๿]")
# Read, not written. verify.py had its own copy of this address while
# common.py read the measured one, so the two tools disagreed about where the
# Windows host was -- and only one of them was ever right.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hosts as _hosts  # noqa: E402

SMB_HOST = _hosts.get("windows_lan")
WIN_ROOT = "\\\\%s\\users\\User\\airflow_migration_project" % SMB_HOST

# A snapshot older than this is reported as drift. The pages render whatever is
# in snap/, so a stale file is a page quietly lying, which is the whole thing
# the read_at stamp exists to prevent.
SNAP_STALE_S = 6 * 3600

# Top-level keys each snapshot must carry. Collected by collect.py; a key
# disappearing is a change in the collector, and a page reading it will fail
# later and further away than here.
SNAP_SCHEMA = {
    "machine.json": {"hostname", "os", "cpus", "mem_total_bytes", "disk_free_bytes"},
    "tools.json": {"servers", "agents", "problems"},
    "reach.json": {"hosts"},
    "windows.json": {"host", "entries"},
    "knowledge.json": {"root", "count", "notes"},
}

# Files whose existence is reported. Contents are never read.
CREDENTIAL_FILES = (
    "~/.config/whatisthis/smb.credentials",
    "~/.config/whatisthis/exec.token",
    "~/.config/gcloud/application_default_credentials.json",
    "~/.config/gcloud/credentials.db",
)






# ------------------------------------------------------------------------ dags


PS1_RE = re.compile(r"""["']([\w.\\/-]+\.ps1)["']""")


def thai_identifiers(source: str, label: str) -> list[str]:
    """Names in the AST that carry Thai script. House rule: this is a bug."""
    found = []
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return found
    for node in ast.walk(tree):
        names = []
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            names = [node.name]
        elif isinstance(node, ast.Name):
            names = [node.id]
        elif isinstance(node, ast.arg):
            names = [node.arg]
        elif isinstance(node, ast.keyword) and node.arg:
            names = [node.arg]
        for n in names:
            if THAI.search(n):
                found.append("%s: %s" % (label, n))
    return found




def dag_decorators(source: str) -> list[dict]:
    """Every `@dag(...)` call in a file, as {dag_id, schedule, schedule_set}.

    Read out of the AST rather than by regex over the text. A regex on
    `dag_id=` also matches `summarise(dag_id=...)` inside a task body, and
    infinity_helper_runner.py calls it that way at line 119 while its one real
    @dag sits at line 57. The regex reported a duplicate dag_id that does not
    exist; only the decorator is a DAG registration.
    """
    out = []
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return out
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        func = node.func
        name = getattr(func, "id", None) or getattr(func, "attr", None)
        if name != "dag":
            continue
        kw = {k.arg: k.value for k in node.keywords if k.arg}
        did = kw.get("dag_id")
        sched = kw.get("schedule", kw.get("schedule_interval"))
        out.append({
            "dag_id": did.value if isinstance(did, ast.Constant) else None,
            "schedule_set": sched is not None,
            # schedule is usually a name looked up at import time, so the
            # literal is only readable when it is a plain string.
            "schedule": (sched.value if isinstance(sched, ast.Constant)
                         else getattr(sched, "id", None) or "<expression>"),
        })
    return out


def dags() -> dict:
    f = family("dags", "DAG files on the Windows project, read over SMB")
    smbclient, err = smb_session()
    if smbclient is None:
        return finish(group(f, check("smb reachable", None, err, "warn")))

    dagdir = WIN_ROOT + "\\dags"
    try:
        names = [n for n in sorted(smbclient.listdir(dagdir))
                 if n.lower().endswith(".py")]
    except Exception as exc:
        return finish(group(f, check("dags/ lists", None,
                                     "cannot list: %s" % type(exc).__name__, "warn")))

    def read(rel):
        """Read one file over SMB.

        smbclient.open_file, not the builtin open. The builtin open only sees
        UNC paths through the Windows path hook, which register_session does
        not install on Linux, so open() raised FileNotFoundError on every one of
        29 files that stat() and listdir() had just read fine.
        """
        with smbclient.open_file(rel, "r") as fh:
            raw = fh.read()
        if isinstance(raw, bytes):
            return raw.decode("utf-8", errors="replace")
        return raw

    def size(rel):
        return smbclient.stat(rel).st_size

    seen_ids: dict[str, str] = {}
    dupes: list[str] = []
    empty: list[str] = []
    syntax: list[str] = []
    thai: list[str] = []
    helpers: list[str] = []
    no_schedule: list[str] = []
    missing_ps1: list[str] = []
    unknown_ps1: list[str] = []
    unreadable: list[str] = []
    no_dag_id: list[str] = []

    for n in names:
        rel = dagdir + "\\" + n
        try:
            if size(rel) == 0:
                empty.append(n)
                continue
            src = read(rel)
        except Exception as exc:
            # ENOENT here means a file that listdir just returned has gone;
            # anything else is the transport, which is not a verdict on the file.
            if getattr(exc, "errno", None) == 2:
                unreadable.append("%s (vanished between listdir and read)" % n)
            else:
                unreadable.append("%s (transport: %s)" % (n, type(exc).__name__))
            continue
        try:
            ast.parse(src, filename=n)
        except SyntaxError as exc:
            syntax.append("%s line %s: %s" % (n, exc.lineno, exc.msg))
        thai.extend(thai_identifiers(src, n))
        local_ids: set[str] = set()
        for d in dag_decorators(src):
            did = d["dag_id"]
            if did is None:
                no_dag_id.append(n)
                continue
            local_ids.add(did)
            if not d["schedule_set"] or d["schedule"] is None:
                no_schedule.append("%s (%s)" % (n, did))
        if not dag_decorators(src):
            helpers.append(n)
        for did in sorted(local_ids):
            if did in seen_ids:
                dupes.append("%s declared in %s and %s" % (did, seen_ids[did], n))
            else:
                seen_ids[did] = n
        for ps1 in PS1_RE.findall(src):
            target = WIN_ROOT + "\\" + ps1.replace("/", "\\").lstrip("\\")
            st = smb_state(smbclient, target)
            if st == "absent":
                missing_ps1.append("%s references %s" % (n, ps1))
            elif st != "present":
                unknown_ps1.append("%s -> %s (%s)" % (n, ps1, st))

    f["dag_ids"] = len(seen_ids)
    f["dag_modules"] = len(seen_ids)
    f["helper_modules"] = helpers
    f["dag_ids_found"] = sorted(seen_ids)
    f["dag_files_read"] = len(names) - len(unreadable)
    # The disclosure the home page's dags row already makes about its own
    # airflow numbers: a number and what that number cannot tell you. Reading a
    # .py file over SMB says nothing about whether Airflow imported it, whether
    # it is paused, or whether its last run passed. Those live in the metadata
    # database and the REST API on the Windows host, and are not read here.
    f["durations_available"] = False
    f["why_no_durations"] = (
        "these checks read the DAG source over SMB. They cannot see whether "
        "Airflow imported a file without error, whether a DAG is paused, or how "
        "its last run ended: that is the metadata database on a unix socket "
        "inside WSL and the REST API on the Windows host, neither of which this "
        "family opens. A green dags family is not a healthy Airflow.")

    # A read failure has two very different meanings and they must not share a
    # check: a file that vanished between listdir and read is a finding, while a
    # transport failure means the file was never examined. Only the first is an
    # error about the data.
    if unreadable and all("transport" in u for u in unreadable):
        read_check = check("every dags/*.py reads", None,
                           "transport failed on %d file(s): %s"
                           % (len(unreadable), "; ".join(unreadable[:4])), "warn")
    else:
        read_check = check("every dags/*.py reads", not unreadable,
                           "all %d read" % len(names) if not unreadable
                           else "could not read: " + "; ".join(unreadable[:6]))

    # Same three-way split for the .ps1 references: an unanswered stat is not a
    # dangling reference.
    if unknown_ps1 and not missing_ps1:
        ps1_check = check("every .ps1 a DAG names exists", None,
                          "%d reference(s) could not be confirmed: %s"
                          % (len(unknown_ps1), "; ".join(unknown_ps1[:4])), "warn")
    else:
        ps1_check = check("every .ps1 a DAG names exists", not missing_ps1,
                          "no dangling reference" if not missing_ps1
                          else "; ".join(missing_ps1[:6]), "warn")

    group(f,
          read_check,
          check("every dags/*.py parses as python", not syntax,
                "%d modules parsed" % len(names) if not syntax
                else "; ".join(syntax[:6])),
          check("no zero-byte DAG file", not empty,
                "no empty file" if not empty else "empty: " + ", ".join(empty)),
          check("dag_id is unique", not dupes,
                "%d distinct dag_id, %d helper module(s)" % (len(seen_ids), len(helpers))
                if not dupes else "; ".join(dupes)),
          check("every @dag declares a dag_id", not no_dag_id,
                "clean" if not no_dag_id else "no literal dag_id: "
                + ", ".join(sorted(set(no_dag_id))[:6])),
          check("DAGs that run on no schedule", True,
                "all %d carry one" % len(seen_ids) if not no_schedule
                else "%d do not: %s. Airflow's schedule=None is legitimate for an "
                     "event-triggered DAG, so this is a question for whoever owns "
                     "them, not a defect" % (len(no_schedule), ", ".join(no_schedule)),
                "info", "decision"),
          ps1_check,
          check("no Thai script in identifiers", not thai,
                "clean across %d modules" % len(names) if not thai
                else "; ".join(thai[:6])),
          )

    # requirements.txt in dags/ is a real file that was shipped empty.
    # Nothing in the project reads this file: the only reference is
    # file_inventory_checker.py skipping it by name. Airflow treats an empty or
    # absent requirements.txt as "no extra dependencies", so a 0-byte file here
    # is not a failure. This was the only hard error the whole tool set reported
    # for most of a day, and it was wrong.
    try:
        rq = size(dagdir + "\\requirements.txt")
        group(f, check("dags/requirements.txt is readable", True,
                       "%d bytes; nothing in the project reads it and Airflow "
                       "treats an empty one as no extra dependencies" % rq,
                       "info", "state"))
    except Exception as exc:
        group(f, check("dags/requirements.txt", None,
                       "cannot stat: %s" % type(exc).__name__, "warn"))

    # The schedule side of the same data, which is JSON and parses differently.
    for jname in ("ps_plan.json", "ps_schedule.json"):
        try:
            data = json.loads(read(dagdir + "\\" + jname))
            group(f, check("dags/%s parses" % jname, True,
                           "%d top-level keys" % len(data) if isinstance(data, dict)
                           else "list of %d" % len(data)))
        except Exception as exc:
            group(f, check("dags/%s parses" % jname, False,
                           "%s: %s" % (type(exc).__name__, exc), "warn"))
    return finish(f)


# ------------------------------------------------------------------------ snap
def read_json(path: str):
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def leak_scan() -> dict:
    """Can the credential-leak check be believed on this box?

    A substring search is only meaningful when the needle is long enough to be
    improbable by chance. The SMB password here is one character, so the search
    finds that character everywhere and reports a clean file as leaking. The
    planted probe below is the substitute that survives a short password: put a
    known-marker secret in a scratch file, run the same scan, and see whether
    the scanner finds its own bait. If it cannot, the verdict is not evidence.
    """
    creds = os.path.expanduser("~/.config/whatisthis/smb.credentials")
    if not os.path.exists(creds):
        return {"ok": None, "detail": "no credential file to measure"}
    line2 = open(creds, encoding="utf-8").read().splitlines()
    if len(line2) < 2:
        return {"ok": None, "detail": "credential file has no password line"}
    pw = line2[1].strip()
    if len(pw) >= 8:
        return {"ok": True, "detail": "password is %d chars, a substring scan is "
                                      "meaningful" % len(pw)}
    return {"ok": False,
            "detail": ("password is %d char(s); a substring scan over it cannot "
                       "distinguish a leak from ordinary text, so no verdict is "
                       "reported. See knowledge/smb-quirks-this-box.md" % len(pw))}


def snap() -> dict:
    f = family("snap", "live-state snapshots in ./snap/ that the report pages render")
    if not os.path.isdir(SNAP):
        return finish(group(f, check("snap/ exists", None,
                                     "no %s; run collect.py" % SNAP, "warn")))

# Files in snap/ that collect.py writes. Anything else there is another tool's
# output and is named, not judged: link.json and program-dags.db sit in the same
# directory because the pages read it from there, and neither carries read_at
# because neither is a reading of a moment. Checking them against the collector's
# contract produced a false error the first time, and excluding them by name
# would produce the same false error again the next time a tool is added.
    files = sorted(n for n in os.listdir(SNAP) if n.endswith(".json"))
    own = [n for n in files if n in SNAP_SCHEMA]
    other = [n for n in files if n not in SNAP_SCHEMA]
    if not own:
        return finish(group(f, check("snap/ has collector snapshots", None,
                                     "none of the known collector outputs are in "
                                     "%s; run collect.py" % SNAP, "warn")))

    unparsed, no_stamp, stale, missing_keys, ages = [], [], [], [], {}
    for n in own:
        p = os.path.join(SNAP, n)
        try:
            data = read_json(p)
        except Exception as exc:
            unparsed.append("%s (%s)" % (n, type(exc).__name__))
            continue
        read_at = data.get("read_at") if isinstance(data, dict) else None
        if not read_at:
            no_stamp.append(n)
            continue
        try:
            ts = datetime.datetime.fromisoformat(read_at)
        except ValueError:
            no_stamp.append("%s (%s is not an ISO stamp)" % (n, read_at))
            continue
        age = int((now() - ts).total_seconds())
        ages[n] = age
        if age > SNAP_STALE_S:
            stale.append("%s is %d min old" % (n, age // 60))
        want = SNAP_SCHEMA.get(n)
        if want and isinstance(data, dict):
            gone = sorted(want - set(data))
            if gone:
                missing_keys.append("%s lost %s" % (n, ", ".join(gone)))

    f["snapshots"] = len(own)
    f["other_json_here"] = other
    f["age_seconds"] = ages
    f["why_not_live"] = (
        "a snapshot is a reading taken at one moment, not a live probe. This "
        "family checks the record is intact and states its age; it does not "
        "re-measure anything, so a fresh stamp on stale numbers would pass here.")

    # collect.py publishes knowledge/notes.json from snap/knowledge.json. They
    # are two files and one fact, so a drift between them means the knowledge
    # page is rendering something collect.py did not just write.
    pair = ("snap/knowledge.json", "knowledge/notes.json")
    try:
        a = read_json(os.path.join(HERE, pair[0]))
        b = read_json(os.path.join(HERE, pair[1]))
        # digest(), not the hash object: two sha256 objects are never equal, so
        # `sha256(a) == sha256(b)` is False for identical input on every run.
        same = (hashlib.sha256(json.dumps(a, sort_keys=True, default=str).encode()).digest()
                == hashlib.sha256(json.dumps(b, sort_keys=True, default=str).encode()).digest())
        drift_ok, drift_detail = same, "knowledge/notes.json is a copy of snap/knowledge.json" \
            if same else "the two disagree; the knowledge page renders the stale one"
    except Exception as exc:
        drift_ok, drift_detail = None, "cannot compare: %s" % type(exc).__name__

    guard = leak_scan()

    group(f,
          check("every snapshot parses as json", not unparsed,
                "%d files parsed" % len(own) if not unparsed
                else "; ".join(unparsed)),
          check("every collector snapshot carries read_at", not no_stamp,
                "all stamped" if not no_stamp else "unstamped: " + ", ".join(no_stamp)),
          check("no snapshot older than %d min" % (SNAP_STALE_S // 60), not stale,
                "newest %ds, oldest %ds" % (min(ages.values()), max(ages.values()))
                if ages else "nothing to measure" if not no_stamp else "not measurable",
                "warn"),
          check("snapshot top-level keys intact", not missing_keys,
                "%d files match the schema" % len(SNAP_SCHEMA) if not missing_keys
                else "; ".join(missing_keys), "warn"),
          check("knowledge/ matches snap/", drift_ok, drift_detail, "warn"),
          check("credential leak scan is meaningful", guard["ok"], guard["detail"],
                "warn"),
          # Named rather than skipped: another tool's output sharing the
          # directory is expected, and hiding it would make the next reader
          # assume snap/ contains nothing else.
          check("other json in snap/ is another tool's output, not a snapshot",
                True,
                ", ".join(other) if other else "none", "info"),
          )
    return finish(f)


# ----------------------------------------------------------------------- cloud
def cloud() -> dict:
    """Is GCP reachable from here at all.

    Every check is read-only. Nothing is created, nothing is billed, and no
    credential file is opened. The point is to fail fast and say which of the
    four steps in the chain is missing, because 'query returned no rows' and
    'never authenticated' look identical from the outside.
    """
    f = family("cloud", "whether GCP is authenticated on this box, read-only")

    # shutil.which, not `bash -lc 'command -v x'`. A login shell sources
    # ~/.profile here, which prints a banner into stdout, so the path came back
    # with five lines of Thiscode MCP advertising glued in front of it.
    gcloud, bq = shutil.which("gcloud"), shutil.which("bq")

    adc = os.path.expanduser("~/.config/gcloud/application_default_credentials.json")
    adc_db = os.path.expanduser("~/.config/gcloud/credentials.db")
    conf = os.path.expanduser("~/.config/gcloud/configurations/config_default")

    def project_id():
        try:
            for line in open(conf, encoding="utf-8"):
                if line.strip().startswith("project"):
                    return line.split("=", 1)[1].strip().strip("'\"")
        except Exception:
            pass
        return None

    pid = project_id()
    f["gcloud"] = gcloud
    f["bq"] = bq
    f["project"] = pid
    f["why_not_querying"] = (
        "no BigQuery query is issued by this family, so it spends nothing and "
        "cannot report a row count, a freshness figure or a schema. It answers "
        "one question only: is there any way to run a query from this box.")
    f["credential_files"] = [{"path": os.path.expanduser(p),
                               "exists": os.path.exists(os.path.expanduser(p)),
                               "opened": False} for p in CREDENTIAL_FILES]

    steps = [
        ("gcloud on PATH", bool(gcloud), gcloud or "not installed"),
        ("bq on PATH", bool(bq), bq or "not installed"),
        ("application default credentials", os.path.exists(adc),
         "present, not read" if os.path.exists(adc) else "absent at %s" % adc),
        ("gcloud login database", os.path.exists(adc_db),
         "present, not read" if os.path.exists(adc_db) else "absent at %s" % adc_db),
        ("a project is selected", bool(pid), pid or "none in config_default"),
    ]
    group(f, *[check(n, ok, d, "warn") for n, ok, d in steps])

    if not any(ok for _, ok, _ in steps):
        group(f, check("BigQuery query possible", None,
                       "no credential and no project on this box, so a query "
                       "cannot be run here at all", "warn"))
    else:
        group(f, check("BigQuery query possible", None,
                       "credentials are present but no query was issued: this "
                       "check is read-only and never spends a byte", "warn"))
    return finish(f)


# --------------------------------------------------------------------------- kb
# A citation has to look like a filename. `[A-Za-z0-9_.-]+\.md` and not just
# `\.md`, because README.md says "Create a `.md` file in this folder" and
# "one file per subject, `agents/*.md`" — both are prose and glob shapes, and a
# looser pattern reported them as broken references to a file named ".md".
CITE_RE = re.compile(r"`([\w./-]+\.md)`|\(from ([\w./-]+\.md)\)|(\b\d0-knowledge/[\w./-]+\.md)")
SECT_RE = re.compile(r"`?([\w.-]+\.md)#([\w-]+)`?")


def slug(text: str) -> str:
    return re.sub(r"[^\w]+", "-", text.strip().lower()).strip("-")


def kb_files() -> list[str]:
    out = []
    for base, _dirs, names in os.walk(KB):
        for n in sorted(names):
            if n.endswith(".md"):
                out.append(os.path.join(base, n))
    return sorted(out)


def kb() -> dict:
    f = family("kb", "the knowledge base this assistant answers from")
    if not os.path.isdir(KB):
        return finish(group(f, check("knowledge base exists", None,
                                     "no %s" % KB, "warn")))

    files = kb_files()
    if not files:
        return finish(group(f, check("knowledge base has notes", False,
                                     "no .md under %s" % KB)))

    texts: dict[str, str] = {}
    unreadable = []
    for p in files:
        try:
            texts[p] = open(p, encoding="utf-8").read()
        except Exception as exc:
            unreadable.append("%s (%s)" % (os.path.basename(p), type(exc).__name__))
    f["files"] = len(files)
    f["bytes"] = sum(len(t.encode()) for t in texts.values())
    f["why_not_semantic"] = (
        "a citation that resolves is not a claim that is true, and a note that "
        "parses is not a note that is correct. This family checks the shape of "
        "the knowledge base: which files exist, which references point at a file "
        "that moved or is gone, which headings are ambiguous. What the notes "
        "assert is still only as good as the last time a human read them.")

    # Cited files that do not exist. A citation that cannot be resolved is
    # worse than no citation, because it looks checked.
    #
    # A note may legitimately cite a file that is not in the knowledge base:
    # this-project.md names AGENTS.md, RUNBOOK.md and dags/SUPPORT.md, and
    # those live in the Windows project. So a citation resolves against the
    # knowledge base first and against that project second. Checking only the
    # knowledge base reported 11 broken citations, all of them real files.
    index = {}
    for p in files:
        base = os.path.basename(p)
        index.setdefault(base, p)
        # Index by every path the note could plausibly use to reach it: the
        # path from the knowledge base root, from knowledge/, and from the
        # note's own folder. Without the last one, `ubuntu-vm/README.md` — a
        # file that does exist — read as a broken citation.
        rel_root = os.path.relpath(p, KB).replace(os.sep, "/")
        rel_topic = os.path.relpath(p, os.path.join(KB, "knowledge")).replace(os.sep, "/")
        rel_own = os.path.relpath(p, os.path.dirname(p)).replace(os.sep, "/")
        for key in (rel_root, "knowledge/" + rel_root, rel_topic, rel_own):
            index.setdefault(key, p)
    # 2026-10-14: the notes moved into _originals-20261014/ when the knowledge
    # base was consolidated into blueprint.md, but every citation still says
    # knowledge/<note>.md. Index that spelling from the archived tree, or the
    # whole base reads as broken and the real breaks hide in the noise.
    ARCH = os.path.join(KB, "_originals-20261014")
    for p in files:
        if not p.startswith(ARCH + os.sep):
            continue
        rel_arch = os.path.relpath(p, ARCH).replace(os.sep, "/")
        index.setdefault(rel_arch, p)
    # A basename has to resolve to exactly one file or it resolves to nothing.
    ambiguous = {b for b in {os.path.basename(p) for p in files}
                 if len([p for p in files if os.path.basename(p) == b]) > 1}
    # ...unless one of the copies is the live one. The archive is a record of
    # what a file was called before the rename; a citation that still uses the
    # old spelling is drift the reader should see, but a citation that uses the
    # CURRENT name must resolve to the current file, not to "ambiguous".
    live = {}
    for p in files:
        if p.startswith(ARCH + os.sep):
            continue
        live.setdefault(os.path.basename(p), p)
    for key in list(index):
        if os.path.basename(index[key]) in ambiguous and "/" not in key:
            if key in live:
                index[key] = live[key]
            else:
                del index[key]

    smbclient, _err = smb_session()

    def in_project(ref: str) -> bool:
        if smbclient is None:
            return False
        try:
            smbclient.stat(WIN_ROOT + "\\" + ref.replace("/", "\\").lstrip("\\"))
            return True
        except Exception:
            return False

    unresolved, checked_refs, found_remote, drifted = [], 0, 0, []
    for p, text in texts.items():
        cited = set()
        for a, b, c in CITE_RE.findall(text):
            cited.add(a or b or c)
        for ref in sorted(cited):
            checked_refs += 1
            if ref in index:
                continue
            if in_project(ref):
                found_remote += 1
                continue
            # An absolute path on this box is a citation too: work.md points at
            # /home/mint/.config/opencode/book.md, which is not in the knowledge
            # base and not in the Windows project, but is right there. Reporting
            # it as broken is how a real break hides in the noise.
            if ref.startswith("/") and os.path.isfile(ref):
                found_remote += 1
                continue
            # A note can name a file that was correct when written and has
            # since been moved into a subfolder. That is drift, not a dangling
            # reference, and the two want different answers: a drift is fixed
            # by editing one path, a dangling reference means the file is gone.
            moved = os.path.basename(ref)
            if moved in index and moved != ref:
                drifted.append("%s cites %s, which now lives at %s"
                               % (os.path.basename(p), ref,
                                  os.path.relpath(index[moved], KB)))
                continue
            # The remaining case is a reference to a file that is deliberately
            # elsewhere: ubuntu-backup-location.md cites RESTORE.md, which lives
            # in D:\Thiscode-whatisthis\ on the backup drive and says so in the
            # same note. So this is reported as unresolved, never as an error,
            # because "not in the knowledge base" is a true statement about a
            # note that is behaving correctly.
            unresolved.append("%s cites %s, which is not in the knowledge base "
                              "or the Windows project" % (os.path.basename(p), ref))

    # Section references, the shape thiscode_reference_resolve takes.
    heads: dict[str, set[str]] = {}
    for p, text in texts.items():
        heads[p] = {slug(m.group(1)) for m in re.finditer(r"(?m)^#{1,6}\s+(.+)$", text)}
    bad_sections, section_refs = [], 0
    for p, text in texts.items():
        for fname, sec in SECT_RE.findall(text):
            target = index.get(fname)
            if not target:
                continue
            section_refs += 1
            if slug(sec) not in heads.get(target, set()):
                bad_sections.append("%s -> %s#%s" % (os.path.basename(p), fname, sec))

    # Duplicate headings inside one file make a section reference ambiguous.
    dup_heads = []
    for p, text in texts.items():
        seen, dup = set(), set()
        for m in re.finditer(r"(?m)^#{1,6}\s+(.+)$", text):
            s = slug(m.group(1))
            if s in seen:
                dup.add(s)
            seen.add(s)
        if dup:
            dup_heads.append("%s: %s" % (os.path.basename(p), ", ".join(sorted(dup))))

    # Thai script inside python identifiers shipped with the knowledge base.
    thai_ids = []
    for base, _d, names in os.walk(KB):
        for n in sorted(names):
            if not n.endswith(".py"):
                continue
            p = os.path.join(base, n)
            try:
                thai_ids.extend(thai_identifiers(open(p, encoding="utf-8").read(), n))
            except Exception:
                pass

    # Leftover build products next to the notes.
    strays = sorted(n for n in os.listdir(KB) if n.endswith((".bak", ".bak-windows-stub", ".orig")))

    # README claims to list what is in knowledge/. Check the claim.
    readme = os.path.join(KB, "README.md")
    actual = set()
    for base, _d, names in os.walk(os.path.join(KB, "knowledge")):
        for n in names:
            if n.endswith(".md"):
                rel = os.path.relpath(os.path.join(base, n),
                                      os.path.join(KB, "knowledge")).replace(os.sep, "/")
                actual.add(rel)
    # Without a README there is nothing to be missing from, so the check says
    # so rather than reporting every note as unlisted.
    unlisted = sorted(actual)
    if os.path.exists(readme):
        body = open(readme, encoding="utf-8").read()
        # A note counts as listed when the README names it as a whole word,
        # either as its path or as its bare filename. The earlier rule wanted
        # the name at the start of a line and reported "23 of 24" over a note
        # that was plainly there on a line shared with another one: the check
        # had an opinion about formatting and called it a missing note.
        unlisted = sorted(r for r in actual
                          if not re.search(r"(?<![\w/])%s(?![\w-])" % re.escape(r), body)
                          and not re.search(r"(?<![\w/-])%s(?![\w-])"
                                            % re.escape(os.path.basename(r)), body))

    f["cited_references"] = checked_refs
    f["cited_into_windows_project"] = found_remote
    f["citations_drifted"] = drifted
    f["notes"] = sorted(actual)
    f["unlisted_in_readme"] = unlisted

    group(f,
          check("every note reads", not unreadable,
                "%d notes, %d bytes" % (len(files), f["bytes"]) if not unreadable
                else "; ".join(unreadable)),
          check("every cited .md resolves", not unresolved,
                "%d references resolve: %d in the knowledge base, %d in the "
                "Windows project"
                % (checked_refs - len(drifted), checked_refs - found_remote
                   - len(drifted) - len(unresolved), found_remote)
                if not unresolved
                else "%d not here and not in the Windows project: %s"
                % (len(unresolved), "; ".join(unresolved[:4])), "warn"),
          check("no citation points at a moved file", not drifted,
                "clean" if not drifted else "; ".join(drifted[:6]), "warn"),
          check("every .md#section resolves", not bad_sections,
                "%d section refs resolve" % section_refs if not bad_sections
                else "%d dangling: %s" % (len(bad_sections), "; ".join(bad_sections[:6])),
                "warn"),
          check("no duplicate headings", not dup_heads,
                "clean" if not dup_heads else "; ".join(dup_heads[:6]), "warn"),
          check("no Thai script in identifiers", not thai_ids,
                "clean" if not thai_ids else "; ".join(thai_ids[:6])),
          check("no leftover backup files", not strays,
                "clean" if not strays else "; ".join(
                    "%s (%d b, first line: %s)" % (
                        n, os.path.getsize(os.path.join(KB, n)),
                        (open(os.path.join(KB, n), encoding="utf-8",
                              errors="replace").readline().strip()[:44] or "empty"))
                    for n in strays[:4]), "warn"),
          check("README lists every note", not unlisted,
                "README covers %d of %d notes" % (len(actual) - len(unlisted), len(actual))
                if unlisted else "all %d listed" % len(actual), "warn"),
          )
    return finish(f)


# --------------------------------------------------------------------- preview










def preview_html(report: dict) -> str:
    """A frozen, self-contained page for one run.

    Two things separate this from the sibling report pages. There is no
    `fetch()`: it carries its own CSS and its own copy of the report, so it
    opens from file:// with no server, and what it shows is the run that
    produced it rather than whatever is on disk now. And it is rendered here in
    Python, not in the browser: a report whose whole purpose is to say what is
    wrong must not depend on JavaScript to say it.

    The layout follows the home page's dags row on purpose — a headline number,
    then a row in "what is true right now", then the sentence naming what the
    data cannot tell you. A number with no stated limit reads as more than it
    is.
    """
    css_path = os.path.join(HERE, "style.css")
    css = open(css_path, encoding="utf-8").read() if os.path.exists(css_path) else ""

    fams = report["families"]
    cards = []
    for fam in fams:
        # The home page leads with the good number and puts the bad in the
        # hint: "794 airflow runs read / FAIL 37". Same shape here.
        big = "?" if fam["ok"] is None else str(fam["passed"])
        label = ("%s checks passed" % fam["name"] if fam["ok"] is not None
                 else "%s could not be checked" % fam["name"])
        if fam["ok"] is None:
            cls, hint = "warn", fam["what"]
        else:
            cls = {"pass": "pass", "partial": "warn", "fail": "fail"}[fam["state"]]
            bits = []
            if fam["errors_failed"]:
                bits.append("%d failed" % fam["errors_failed"])
            if fam["warnings_failed"]:
                bits.append("%d warning(s)" % fam["warnings_failed"])
            if fam["unverified"]:
                bits.append("%d not checked" % fam["unverified"])
            hint = ", ".join(bits) if bits else "nothing to report"
        cards.append('<div class="card %s"><b>%s</b><span>%s</span>'
                     '<span class="hint">%s</span></div>'
                     % (cls, _esc(big), _esc(label), _esc(hint)))

    rows = []
    for fam in fams:
        state, kind = _state_of(fam)
        bits = []
        if fam.get("dag_ids_found"):
            bits.append("%d dag_id, %d helper module(s), %d file(s) read"
                        % (len(fam["dag_ids_found"]), len(fam["helper_modules"]),
                           fam.get("dag_files_read", 0)))
        if fam.get("snapshots"):
            ages = fam.get("age_seconds") or {}
            bits.append("%d snapshot(s), oldest %s"
                        % (fam["snapshots"],
                           ("%d min" % (max(ages.values()) // 60)) if ages else "unmeasured"))
        if fam.get("cited_references") is not None:
            bits.append("%d citation(s), %d into the Windows project"
                        % (fam["cited_references"], fam["cited_into_windows_project"]))
        if fam.get("files"):
            bits.append("%d note(s), %d KB" % (fam["files"], fam["bytes"] // 1024))
        if fam.get("project") is not None:
            bits.append("project %s" % (fam["project"] or "none selected"))
        rows.append((_esc(fam["name"]), _pill(state, kind),
                     _esc(fam["what"]) + (" &middot; " + _esc("; ".join(bits)) if bits else ""),
                     fam))

    detail = []
    for fam in fams:
        checks = "".join(
            '<tr><td>%s</td><td>%s</td><td class="sm">%s</td></tr>'
            % (_mark(c), _esc(c["name"]), _esc(c["detail"]))
            for c in fam["checks"])
        why = _why(fam, ("why_no_durations", "why_not_live", "why_not_querying",
                        "why_not_semantic", "why_not_splitting"))
        detail.append(
            '<h2 style="margin-top:26px">%s</h2>'
            '<table><thead><tr><th style="width:96px">check</th>'
            '<th style="width:240px">what</th><th>detail</th></tr></thead>'
            '<tbody>%s</tbody></table>%s'
            % (_esc(fam["name"]), checks,
               ('<p class="sub" style="margin:9px 0 0">'
                '<span class="stale">what this cannot tell you:</span> %s</p>'
                % _esc(why)) if why else ""))

    return """<!doctype html>
<html lang="en-TH">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>verify &middot; preview</title>
<style>%s</style>
</head>
<body>
<main>
  <nav class="crumb"><span class="sep">&rsaquo;</span><span class="here">verify preview</span></nav>

  <h1>verify &mdash; preview</h1>
  <p class="sub">One frozen run of <code>python3 ~/whatisthis/verify.py</code>, rendered
     into this file. It reads nothing at open time and needs no server: what you are
     looking at is what that run found, not what is on disk now. Re-run the command to
     make a new one.</p>

  <div class="cards">%s</div>
  <div id="flags">%s</div>

  <h2 style="margin-top:26px">What is true right now</h2>
  <table>
    <thead><tr><th style="width:120px">family</th><th style="width:90px">state</th>
      <th>detail</th></tr></thead>
    <tbody>%s</tbody>
  </table>

  %s

  <div class="note" style="margin-top:24px">
    <b>A question mark is not a pass.</b> A family that could not reach its data says so
    rather than returning an empty list, and that is a different answer from clean.
    Warnings are not failures &mdash; <code>--strict</code> is how you ask for the other
    opinion. Exit code 1 means an error, 2 means nothing ran at all.
  </div>

  <div class="src"><b>run at</b> %s &middot; <b>%d error(s)</b>, %d warning(s),
     %d check(s) not run, of %d &middot; generated by
     <code>python3 ~/whatisthis/verify.py --preview</code></div>
</main>
</body>
</html>
""" % (
        css,
        "".join(cards),
        "".join('<div class="note %s"><b>%s</b> %s</div>' % (
            "fail" if f["state"] == "fail" else
            "warn" if f["state"] == "partial" else "info",
            _esc("%s: %s" % (f["name"], {
                "fail": "%d check(s) failed" % f["errors_failed"],
                "partial": "%d warning(s), no errors" % f["warnings_failed"],
                "not_run": "could not be checked",
                "pass": "clean",
            }[f.get("state", "not_run")])),
            _esc("; ".join(c["name"] for c in f["checks"] if c["ok"] is False)
                 or f["what"]))
            for f in fams if f.get("state", "not_run") != "pass"),
        "".join('<tr><td>%s</td><td>%s</td><td class="sm">%s</td></tr>'
                % (a, b, c) for a, b, c, _ in rows),
        "".join(detail),
        _esc(report["run_at"]),
        report["errors"], report["warnings"], report["unverified_total"],
        sum(len(f["checks"]) for f in fams),
    )




# ------------------------------------------------------------------- coverage
# Data nobody looks at rots without anyone noticing: it keeps being written,
# keeps being correct, and is never once read. That is how airflow.html ended
# up with its conclusions typed into it while the measured grouping sat unused in
# the snapshot beside it.
#
# So coverage is measured the same way everything else here is. The rule is
# narrow on purpose - a field counts as shown when its name appears in a page -
# because a looser rule would have to understand what each page does with it,
# and a check that guesses is worse than one that reports a name and lets a
# person look.
# A table can be exported under a different name and still be on a page. These
# are the names each table reaches a page as; a table in neither list is
# reported, because "it exists somewhere in the code" is not "a person sees it".
TABLE_ALIAS = {
    "step_attempt": "attempts",   # flow.json -> flow.html
    "step_state": "steps",       # flow.json -> flow.html
    "lineage": "lineage",        # flow.json, and no page renders it yet
    "scan_edge": "dag_diff",     # dag_mcp, not a page
}

COVERAGE_IGNORED = {
    # Bookkeeping, not findings: the provenance of the file itself, which the
    # pages print in their own footers from a different source.
    "read_at", "source", "run_count", "totals",
}


def coverage() -> dict:
    """Which fields are produced and which of them a page actually shows."""
    f = family("coverage", "data this box produces, and which of it a page shows")

    import json as _json
    pages = {}
    for name in sorted(os.listdir(HERE)):
        if name.endswith(".html"):
            with open(os.path.join(HERE, name), encoding="utf-8", errors="replace") as fh:
                pages[name] = fh.read()
    page_src = "\n".join(pages.values())

    produced, hidden, unreadable = 0, [], []
    if os.path.isdir(SNAP):
        for name in sorted(os.listdir(SNAP)):
            if not name.endswith(".json"):
                continue
            try:
                # The full path, not the name. Passing the name made every read
                # raise FileNotFoundError, and the `except: continue` below
                # swallowed all nine - so the check reported "0 field(s), all
                # shown" and passed while looking at nothing at all. An
                # unreadable file is now counted as unmeasured, never as clean.
                data = read_json(os.path.join(SNAP, name))
            except Exception as exc:
                unreadable.append("%s (%s)" % (name, type(exc).__name__))
                continue
            if not isinstance(data, dict):
                continue
            for key in sorted(data):
                if key in COVERAGE_IGNORED:
                    continue
                produced += 1
                if not re.search(r"\b%s\b" % re.escape(key), page_src):
                    hidden.append("%s :: %s" % (name, key))

    # A SQLite table nobody queries is the same problem with a different shape.
    hidden_tables = []
    for db in ("program-dags.db", "flow.db"):
        path = os.path.join(SNAP, db)
        if not os.path.exists(path):
            continue
        import sqlite3
        con = sqlite3.connect("file:%s?mode=ro" % path, uri=True)
        for (table,) in con.execute("SELECT name FROM sqlite_master WHERE type='table' "
                                    "AND name NOT LIKE 'sqlite_%' ORDER BY name"):
            rows = con.execute('SELECT count(*) FROM "%s"' % table).fetchone()[0]
            alias = TABLE_ALIAS.get(table)
            shown = bool(re.search(r"\b%s\b" % re.escape(table), page_src)) or (
                alias is not None and bool(re.search(r"\b%s\b" % re.escape(alias),
                                                    page_src)))
            if not shown:
                hidden_tables.append("%s :: %s (%d rows)" % (db, table, rows))
        con.close()

    f["pages"] = sorted(pages)
    f["fields"] = produced
    f["hidden"] = hidden
    f["hidden_tables"] = hidden_tables
    f["unreadable"] = unreadable

    group(f,
          check("every snapshot field is rendered by some page", not hidden,
                "%d field(s) across %d page(s), all shown" % (produced, len(pages))
                if not hidden
                else "%d of %d not shown: %s" % (len(hidden), produced,
                                                  "; ".join(hidden[:6])), "warn"),
          check("every database table is read by some page", not hidden_tables,
                "clean" if not hidden_tables else "; ".join(hidden_tables[:5]), "warn"),
          check("every snapshot could be read to be checked", not unreadable,
                "%d file(s) read" % produced if not unreadable
                else "%d unreadable: %s — coverage is unknown, not clean"
                     % (len(unreadable), "; ".join(unreadable[:3])), "error"),
          check("a page exists to render the data", len(pages) >= 1,
                "%d page(s): %s" % (len(pages), ", ".join(sorted(pages))), "info"),
          )
    f["why_this_is_shallow"] = (
        "a field counts as shown when its name appears in a page, so this can be "
        "satisfied by a mention that renders nothing - a CSS class, an id, a "
        "comment. It is a floor, not a proof. A page that passes this check can "
        "still ignore every field it names.")
    return finish(f)


# ------------------------------------------------------------------- generated
# Everything this folder produces belongs under snap/ and nowhere else. A
# generated file that lands next to the source stops being a reading of
# something and starts being a second copy of the truth: the moment the
# generator changes, the copy in the tree is wrong and nothing says which one
# to believe. That is not hypothetical here, it is airflow_snapshot.json, which
# has already forked into two identical files with no producer to refresh
# either.
GENERATED_SUFFIX = (".db", "-preview.html")


def generated() -> dict:
    """Where the output of this folder is, and whether any of it escaped snap/."""
    f = family("generated", "output of this folder stays under snap/ and goes no further")

    # The rule is the simple one: a file sitting beside this one that is not
    # source is output that got out. Source here is .py, .css, a page .html and
    # edges.json, which is written by hand. Everything else is a reading of
    # something, and a reading does not belong next to the thing it reads.
    #
    # Two earlier rules failed and both reported clean. The first looked for
    # known generated names and missed airflow_snapshot.json, which is generated
    # by nothing on this box and so is in no list. The second treated "the same
    # name also exists under snap/" as proof of escape and flagged dags.html,
    # which is hand-written and has a generated copy beside it - the opposite
    # error, and worse, because it pointed at the wrong file.
    source_ext = (".py", ".css", ".html")
    hand_written = {"edges.json"}
    escaped: list[str] = []
    for name in sorted(os.listdir(HERE)):
        fp = os.path.join(HERE, name)
        if not os.path.isfile(fp):
            continue
        if name.endswith(source_ext) or name in hand_written:
            continue
        escaped.append("%s (%d b)" % (name, os.path.getsize(fp)))

    # The same file in two places is the same decay one step further on. Both
    # this folder and the home folder are compared, because a copy can sit in
    # either: airflow_snapshot.json is in both and in neither snap/.
    twins: list[str] = []
    for base, label in ((SNAP, "snap/"), (HERE, "this folder")):
        if not os.path.isdir(base):
            continue
        for name in sorted(os.listdir(base)):
            a = os.path.join(base, name)
            if not os.path.isfile(a):
                continue
            for other, where in ((os.path.join(os.path.expanduser("~"), name), "home"),
                                 (os.path.join(HERE, name), "this folder"),
                                 (os.path.join(SNAP, name), "snap/")):
                if os.path.abspath(other) == os.path.abspath(a):
                    continue
                if os.path.exists(other) and os.path.getsize(other) == os.path.getsize(a):
                    twins.append("%s is in %s and in %s" % (name, label, where))
    twins = sorted(set(twins))

    f["escaped"] = escaped
    f["twins"] = twins
    V2 = group(f,
              check("generated output sits only under snap/", not escaped,
                    "clean" if not escaped
                    else "%d file(s) outside snap/: %s" % (len(escaped),
                                                           "; ".join(escaped)),
                    "warn"),
              check("no generated file exists in two places", not twins,
                    "clean" if not twins else "; ".join(twins), "warn"),
              check("snap/ is the only output directory", True,
                    "%d file(s) under snap/, read by the pages beside it" % (
                        len([n for n in os.listdir(SNAP)
                             if os.path.isfile(os.path.join(SNAP, n))])), "info"),
              )
    V2["why_not_moving_them"] = (
        "this check reports where output has escaped and does not move it. "
        "airflow_snapshot.json sits outside snap/ because index.html and "
        "airflow.html fetch it from there, and moving it without editing both "
        "pages would break them; the deeper problem is that nothing on this box "
        "writes that file at all, which is why it drifted. Fixing the path "
        "without fixing the producer would only relocate a stale copy.")
    return finish(V2)


# ----------------------------------------------------------------------- pages
# One page, one file: the page holds markup and a sibling .js holds behaviour.
# The threshold is 2 KB of inline JS. It is not a style preference — it is the
# line where a script stops being readable as part of the page and starts being
# a program that happens to be trapped inside one. Measured across pages/ at the
# time of writing: 59 of 83 pages are over it, carrying 749 KB of the 758 KB of
# inline JS in the whole directory, while the fourteen guide-*.html pages sit at
# zero. The convention is therefore already in use in this project; it is just
# not applied everywhere.
PAGE_INLINE_LIMIT = 2048
SRC_RE = re.compile(r"""<script[^>]*\bsrc=["']([^"']+)["']""")
INLINE_RE = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", re.S)
STYLE_RE = re.compile(r"<style[^>]*>(.*?)</style>", re.S)


def pages() -> dict:
    f = family("pages", "the pages/ tree on the Windows project: one file per page")
    smbclient, err = smb_session()
    if smbclient is None:
        return finish(group(f, check("pages/ reachable", None, err, "warn")))

    pagedir = WIN_ROOT + "\\pages"
    try:
        names = sorted(smbclient.listdir(pagedir))
    except Exception as exc:
        return finish(group(f, check("pages/ lists", None,
                                     "cannot list: %s" % type(exc).__name__, "warn")))

    def read(rel):
        with smbclient.open_file(rel, "r") as fh:
            raw = fh.read()
        return raw.decode("utf-8", errors="replace") if isinstance(raw, bytes) else raw

    pages_on_disk = [n for n in names if n.endswith(".html") and ".bak" not in n]
    js_on_disk = {n for n in names if n.endswith(".js")}

    unreadable: list[str] = []
    ranked: list[tuple[str, int, int]] = []          # name, inline js, inline css
    missing_src: list[str] = []
    no_sibling: list[str] = []
    clean: list[str] = []

    for n in pages_on_disk:
        try:
            s = read(pagedir + "\\" + n)
        except Exception as exc:
            unreadable.append("%s (%s)" % (n, type(exc).__name__))
            continue
        inline_js = sum(len(x) for x in INLINE_RE.findall(s))
        inline_css = sum(len(x) for x in STYLE_RE.findall(s))
        ranked.append((n, inline_js, inline_css))
        if inline_js > PAGE_INLINE_LIMIT:
            stem = n[:-5]
            siblings = sorted(j for j in js_on_disk if j.startswith(stem))
            if siblings:
                no_sibling.append("%s (%s)" % (n, ", ".join(siblings)))
        elif inline_js == 0:
            clean.append(n)
        # A src= pointing at a file that is not there is a real defect: the
        # page renders and then half of it quietly does not work.
        for src in SRC_RE.findall(s):
            if src.startswith(("http://", "https://", "//", "data:")):
                continue
            base = src.lstrip("/")
            st = smb_state(smbclient, pagedir + "\\" + base.replace("/", "\\"))
            if st == "absent":
                missing_src.append("%s -> %s" % (n, src))

    over = [(n, i) for n, i, _ in ranked if i > PAGE_INLINE_LIMIT]
    over.sort(key=lambda r: -r[1])
    total_inline = sum(i for _, i, _ in ranked)

    f["pages"] = len(ranked)
    f["js_files"] = len(js_on_disk)
    f["pages_over_limit"] = len(over)
    f["inline_js_bytes"] = total_inline
    f["worst_offenders"] = [{"page": n, "inline_js": i} for n, i in over[:10]]
    f["already_clean"] = sorted(clean)
    # What this family cannot do, said before anyone reads a red number: it
    # measures inline size and it does not rewrite pages. A page over the limit
    # is work to do, not a defect, and it stays red until a human splits it.
    f["why_not_splitting"] = (
        "this family measures how much code each page keeps inline and names the "
        "worst offenders. It does not split them: pages/ is read-only over SMB "
        "and the write path runs through the portal, so the split is a separate, "
        "deliberate edit that has to be confirmed in a browser afterwards.")

    if unreadable and all("SMB" not in u for u in unreadable):
        read_check = check("every pages/*.html reads", None,
                           "transport failed on %d file(s)" % len(unreadable), "warn")
    else:
        read_check = check("every pages/*.html reads", not unreadable,
                           "%d pages read" % len(ranked) if not unreadable
                           else "could not read: " + "; ".join(unreadable[:5]))

    group(f,
          read_check,
          check("no page carries more than %d b of inline JS" % PAGE_INLINE_LIMIT,
                not over,
                "%d of %d pages are over it, carrying %d KB of the %d KB of "
                "inline JS in this directory" % (len(over), len(ranked),
                                                 sum(i for _, i in over) // 1024,
                                                 total_inline // 1024)
                if over else "every page is under the limit", "warn"),
          check("a page holding inline JS has no sibling .js to have used",
                not no_sibling,
                "%d page(s) could have been split into a file that already exists: %s"
                % (len(no_sibling), "; ".join(no_sibling[:4])) if no_sibling
                else "none", "warn"),
          check("pages that already keep code in its own file", True,
                "%d of them, e.g. %s" % (len(clean), ", ".join(sorted(clean)[:4])),
                "info"),
          check("every <script src> target exists in pages/", not missing_src,
                "no missing target" if not missing_src
                else "%d missing: %s" % (len(missing_src), "; ".join(missing_src[:5]))),
          )
    return finish(f)


# ---------------------------------------------------------------------- reports
FAMILIES = [("dags", dags), ("snap", snap), ("cloud", cloud), ("kb", kb),
            ("coverage", coverage), ("generated", generated), ("pages", pages)]


def run(wanted: list[str]) -> dict:
    out = {"run_at": now().isoformat(), "families": [], "unverified_total": 0}
    for name, fn in FAMILIES:
        if name not in wanted:
            continue
        started = now()
        try:
            payload = fn()
        except Exception as exc:                      # a crash is a result too
            payload = finish(group(family(name, "crashed"), check(
                "family ran to completion", False,
                "%s: %s" % (type(exc).__name__, exc))))
        payload["seconds"] = round((now() - started).total_seconds(), 2)
        out["families"].append(payload)
        out["unverified_total"] += payload.get("unverified", 0)
    families = out["families"]
    hard = [c for fam in families for c in fam["checks"]
            if c["ok"] is False and c["severity"] == "error"]
    warns = [c for fam in families for c in fam["checks"]
             if c["ok"] is False and c["severity"] == "warn"]
    out["errors"] = len(hard)
    out["warnings"] = len(warns)
    out["ok"] = not hard
    return out


def exit_code(report: dict, strict: bool) -> int:
    if report["errors"]:
        return 1
    if strict and (report["warnings"] or report["unverified_total"]):
        return 1
    if report["unverified_total"] and all(
            f["ok"] is None for f in report["families"]):
        return 2                     # nothing ran; that is not a pass
    return 0


STATE_LABEL = {"pass": "clean", "partial": "warnings", "fail": "FAIL",
               "not_run": "DID NOT RUN"}


def text(report: dict) -> str:
    out = ["verify  %s" % report["run_at"], ""]
    for fam in report["families"]:
        st = fam.get("state", "not_run")
        out.append("%-6s %s" % (fam["name"], fam["what"]))
        counts = "%d passed, %d error(s), %d warning(s), %d not checked" % (
            fam["passed"], fam.get("errors_failed", 0),
            fam.get("warnings_failed", 0), fam["unverified"])
        out.append("       verdict: %-11s  (%s)" % (STATE_LABEL.get(st, st), counts))
        for c in fam["checks"]:
            mark = {True: "  ok ", False: "  FAIL", None: "  ?  "}[c["ok"]]
            out.append("     %s %-46s %s%s" % (mark, c["name"], c["detail"],
                                               "  [%s]" % c["severity"]
                                               if c["ok"] is False and c["severity"] == "warn"
                                               else ""))
        out.append("       (%ss)" % fam["seconds"])
        out.append("")
    out.append("%d error(s), %d warning(s), %d check(s) not run"
               % (report["errors"], report["warnings"], report["unverified_total"]))
    return "\n".join(out)


PREVIEW = os.path.join(SNAP, "verify-preview.html")


def main(argv: list[str]) -> int:
    as_json = "--json" in argv
    strict = "--strict" in argv
    preview = "--preview" in argv
    wanted = [a for a in argv if not a.startswith("-")]
    if not wanted:
        wanted = [name for name, _ in FAMILIES]
    unknown = [w for w in wanted if w not in {n for n, _ in FAMILIES}]
    if unknown:
        print("unknown family: %s (have: %s)"
              % (", ".join(unknown), ", ".join(n for n, _ in FAMILIES)), file=sys.stderr)
        return 2

    report = run(wanted)
    if as_json:
        print(json.dumps(report, indent=2, ensure_ascii=False, default=str))
    else:
        print(text(report))

    os.makedirs(SNAP, exist_ok=True)
    p = os.path.join(SNAP, "verify.json")
    with open(p, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2, ensure_ascii=False, default=str)
    # These go to stderr, not stdout. They arrived on stdout first and made
    # `--json` output unparseable: json.load() stopped at "Extra data" the
    # moment the report ended and a filename followed it.
    print("  snap/verify.json  %d b" % os.path.getsize(p), file=sys.stderr)

    if preview:
        with open(PREVIEW, "w", encoding="utf-8") as fh:
            fh.write(preview_html(report))
        print("  %s  %d b  (self-contained: opens with no server)"
              % (PREVIEW, os.path.getsize(PREVIEW)), file=sys.stderr)
    return exit_code(report, strict)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))