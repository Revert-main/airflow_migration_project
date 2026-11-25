#!/usr/bin/env python3
"""The layer every tool in this folder shares.

Nothing here checks anything about the data. This is the plumbing that three
tools each had their own copy of, and having three copies was already a bug
waiting to happen: a fix to one was a fix to one.

    verify.py   what is true right now, and what could not be checked
    link.py     what produces what, between programs
    dagstore.py the same, kept so it accumulates

Shared here: the clock, the SMB session and its three-way answer, the
check/family/finish vocabulary, the four-state verdict, and the report shape
(text, json, self-contained preview, snapshot file).

**The four states, and why there are four.** `ok` is the pass/fail bit the exit
code uses. `state` is the honest one for a human: pass, partial (warnings only),
fail, not_run. A family whose only red checks are warnings is partial, not
failed — the home page's table already makes that distinction and called the same
thing "partial". Collapsing the two is how a report cries wolf on every run.

**stdout is the report; stderr is chatter.** `--json` prints JSON to stdout and
nothing else. A status line about which file was written went to stdout first and
made json.load() stop at "Extra data" the moment the report ended.
"""

from __future__ import annotations

import datetime
import importlib
import importlib.util
import json
import os
import sys
from typing import Any, Callable

HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.join(HERE, "snap")
TZ = datetime.timezone(datetime.timedelta(hours=7))

# Read from hosts.json rather than written here. Nineteen files held the portal
# address as a literal before this existed; common.py is the module everything of
# mine imports, so it is the right place for the change to land once.
import hosts  # noqa: E402  (resolved by path; see the note in wt.py)

WIN_HOST = hosts.get("windows_lan")
WIN_ROOT = "\\\\%s\\users\\User\\airflow_migration_project" % WIN_HOST


def now() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc).astimezone(TZ)


# ------------------------------------------------------------------- the clock
def stamp(payload: dict) -> dict:
    payload["read_at"] = payload.get("read_at") or now().isoformat()
    return payload


# ------------------------------------------------------------------------- smb
def reexec_with_smb() -> None:
    """Move into the interpreter that has smbclient.

    The re-exec runs sys.argv[0], not this file. Using __file__ meant that when
    link.py imported verify.py for its SMB session, verify.py re-executed itself
    and printed its own report: `python3 link.py` produced the verify output and
    no link output at all.
    """
    if importlib.util.find_spec("smbclient") is not None:
        return
    for venv in ("~/.venvs/smb", "~/.venvs/smb/bin/python"):
        p = os.path.expanduser(venv)
        exe = p if os.path.isfile(p) and os.access(p, os.X_OK) else os.path.join(p, "bin/python")
        if os.path.isfile(exe):
            entry = sys.argv[0] if sys.argv and sys.argv[0] else os.path.abspath(__file__)
            os.execv(exe, [exe, os.path.abspath(entry)] + sys.argv[1:])


reexec_with_smb()


PROFILE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                            "snap", "smb_profile.json")


def _remembered_profile() -> str | None:
    """The option-set name that worked here last time, or None.

    A name, not a dict. The file on disk holds host, options and a timestamp;
    handing the whole record to a loop that expects (name, opts) tries to
    unpack three values into two. The host is checked here so a machine that
    moved re-tries the list from the top rather than reusing a profile that
    was proven against a different host.
    """
    try:
        with open(PROFILE_FILE, encoding="utf-8") as fh:
            d = json.load(fh)
    except (OSError, ValueError):
        return None
    if not isinstance(d, dict) or d.get("host") != WIN_HOST:
        return None
    name = d.get("options")
    return name if isinstance(name, str) and name in SMB_OPTION_SETS else None


def _remember_profile(name: str, host: str) -> None:
    try:
        os.makedirs(os.path.dirname(PROFILE_FILE), exist_ok=True)
        with open(PROFILE_FILE, "w", encoding="utf-8") as fh:
            json.dump({"host": host, "options": name, "at": now().isoformat()}, fh, indent=2)
        os.chmod(PROFILE_FILE, 0o600)
    except OSError:
        pass     # remembering is an optimisation, never a requirement


# The option sets, named. Order in this dict is not the order they are tried:
# the one that worked last time is tried first, then these in order.
SMB_OPTION_SETS: dict[str, dict[str, Any]] = {
    "ntlm-no-signing": {"auth_protocol": "ntlm", "require_signing": False,
                        "require_secure_negotiate": False},
    "default": {},
    "ntlm-secure-negotiate": {"auth_protocol": "ntlm",
                              "require_secure_negotiate": True},
}


def smb_session() -> tuple[Any, str]:
    """Register the SMB session. Returns (client, "") or (None, reason)."""
    creds = os.path.expanduser("~/.config/whatisthis/smb.credentials")
    if not os.path.exists(creds):
        return None, "no credential file at %s" % creds
    try:
        smbclient = importlib.import_module("smbclient")
        ClientConfig = importlib.import_module("smbclient._pool").ClientConfig
    except Exception as exc:
        return None, "no smbclient in this interpreter: %s" % type(exc).__name__
    raw = open(creds, encoding="utf-8").read().splitlines()
    # Three settings, none cosmetic; this host refuses SMB with the defaults.
    # auth_protocol=ntlm      negotiation falls through to guest, and a guest
    #                          session cannot sign, which is the next failure
    # require_signing=False   NTLM here has no signing key to offer
    # require_secure_negotiate=False
    #                         the MitM downgrade guard reads a signing key and
    #                         raises before any file is read
    # The third is a real protection against a hostile machine-in-the-middle
    # downgrading the dialect and it is off here, deliberately: this reads the
    # user's own LAN. Same trade, same reasoning as wincheck.py.
    # Three settings, and no one of them is right for every host.
    #
    # The strict set -- NTLM, no signing, no secure-negotiate -- is what the
    # Windows host needed while it was reached at its Tailscale address, and it
    # still is: default negotiation there falls through to guest, a guest
    # session cannot sign, and the MitM downgrade guard then raises before any
    # file is read. Same trade as wincheck.py, same reasoning: this reads the
    # user's own LAN.
    #
    # But the same strict set is what fails against the host at the address it
    # answers on this network, where plain negotiation works and forcing NTLM
    # does not. Guessing one set for every host is how a machine that moved
    # looks like a machine that broke. So all three sets are tried, in order,
    # and the one that worked is remembered in snap/smb_profile.json and tried
    # first next time. A remembered profile that stops working falls through to
    # the list like any other.
    remembered = _remembered_profile()
    names: list[str] = []
    if remembered:
        names.append(remembered)
    for key in SMB_OPTION_SETS:
        if key not in names:
            names.append(key)
    sets: list[tuple[str, dict[str, Any]]] = [
        (key, dict(SMB_OPTION_SETS[key])) for key in names]
    last = "no option set was tried"
    for name, opts in sets:
        try:
            ClientConfig().set(username=raw[0].strip(), password=raw[1].strip(),
                               auth_protocol=opts.get("auth_protocol"),
                               require_secure_negotiate=opts.get(
                                   "require_secure_negotiate", False))
            smbclient.register_session(WIN_HOST, username=raw[0].strip(),
                                       password=raw[1].strip(),
                                       connection_timeout=20, **opts)
            _remember_profile(name, WIN_HOST)
            return smbclient, ""
        except Exception as exc:  # noqa: BLE001 - tried the next set
            last = "%s: %s" % (name, str(exc)[:90])
    return None, "auth failed on all %d option sets; last was %s" % (len(sets), last)
    return smbclient, ""


def smb_state(smbclient, path: str) -> str:
    """present / absent / unknown.

    SMB raises one exception type for all three and the difference is the errno:
    ENOENT with STATUS_OBJECT_NAME_NOT_FOUND means the file genuinely is not
    there; a timeout, reset or ACCESS_DENIED means the transport failed, and a
    failed transport says nothing about the file.
    """
    try:
        smbclient.stat(path)
        return "present"
    except Exception as exc:
        if getattr(exc, "errno", None) == 2:
            return "absent"
        return "unknown: %s: %s" % (type(exc).__name__, str(exc)[:70])


def smb_read(smbclient, path: str) -> str:
    """Read one file over SMB as text.

    smbclient.open_file, not the builtin open: the builtin only sees UNC paths
    through the Windows path hook, which register_session does not install on
    Linux, so open() raised FileNotFoundError on 29 files that stat() had just
    read fine.
    """
    with smbclient.open_file(path, "r") as fh:
        raw = fh.read()
    return raw.decode("utf-8", "replace") if isinstance(raw, bytes) else raw


# ---------------------------------------------------------------- the vocabulary
# What a finding *is*, which is a different question from how loud it is.
#   defect   something is broken and someone should fix it
#   state    a true fact about this machine, correctly reported and not wrong
#   gap      work this tool set has not done yet, named so it can be scheduled
#   decision something only a person can settle
# Reporting all four at the same volume is how a tool trains its reader to
# ignore it, which is why wt.py triage groups by this and not by severity.
KINDS = ("defect", "state", "gap", "decision")


def check(name: str, ok: bool | None, detail: str, severity: str = "error",
          kind: str = "defect") -> dict:
    return {"name": name, "ok": ok, "detail": detail, "severity": severity,
            "kind": kind}


def family(name: str, what: str) -> dict:
    return {"name": name, "what": what, "ok": True, "checks": [], "read_at": None}


def group(f: dict, *checks: dict) -> dict:
    f["checks"].extend(checks)
    return f


def finish(f: dict) -> dict:
    f["read_at"] = now().isoformat()
    verdicts = [c["ok"] for c in f["checks"]]
    if all(v is None for v in verdicts) or not f["checks"]:
        f["ok"] = None
    elif any(v is False for v in verdicts):
        f["ok"] = False
    else:
        f["ok"] = True
    bad = [c for c in f["checks"] if c["ok"] is False]
    f["failed"] = len(bad)
    f["passed"] = sum(1 for v in verdicts if v is True)
    f["unverified"] = sum(1 for v in verdicts if v is None)
    f["warnings"] = sum(1 for c in f["checks"] if c["severity"] == "warn")
    f["errors_failed"] = sum(1 for c in bad if c["severity"] == "error")
    f["warnings_failed"] = sum(1 for c in bad if c["severity"] == "warn")
    if f["ok"] is None:
        f["state"] = "not_run"
    elif f["errors_failed"]:
        f["state"] = "fail"
    elif f["warnings_failed"]:
        f["state"] = "partial"
    else:
        f["state"] = "pass"
    return f


STATE_LABEL = {"pass": "clean", "partial": "warnings", "fail": "FAIL",
               "not_run": "DID NOT RUN"}


def state_of(fam: dict) -> tuple[str, str]:
    """(label, pill kind) for one family, four ways. Same mapping as the pages."""
    return {"pass": ("yes", "pass"), "partial": ("partial", "warn"),
            "fail": ("no", "fail"), "not_run": ("not run", "info")}[
        fam.get("state", "not_run")]


# ------------------------------------------------------------------- the markup
def esc(s: Any) -> str:
    return (str("" if s is None else s).replace("&", "&amp;").replace("<", "&lt;")
            .replace(">", "&gt;").replace('"', "&quot;").replace("'", "&#39;"))


def pill(text: Any, kind: str = "mute") -> str:
    return '<span class="pill %s">%s</span>' % (kind, esc(text))


def mark(c: dict) -> str:
    if c["ok"] is True:
        return pill("ok", "pass")
    if c["ok"] is False:
        return pill("warn", "warn") if c["severity"] == "warn" else pill("fail", "fail")
    return pill("not checked", "info")


def why(fam: dict, keys: tuple[str, ...]) -> str:
    for key in keys:
        if fam.get(key):
            return fam[key]
    return ""


# Short aliases. link.py was written against verify.py's private names and uses
# V._esc / V._pill; aliasing here means switching it to the shared layer is one
# line instead of renaming a dozen call sites.
_esc = esc
_pill = pill
_mark = mark
_state_of = state_of
_why = why


def kb_size(n: Any) -> str:
    n = int(n or 0)
    return ("—" if not n else "%d B" % n if n < 1024 else
            "%.1f KB" % (n / 1024) if n < 1048576 else "%.1f MB" % (n / 1048576))


# -------------------------------------------------------------------- snapshots
def write_snapshot(name: str, payload: dict) -> str:
    os.makedirs(SNAP, exist_ok=True)
    p = os.path.join(SNAP, name)
    with open(p, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2, ensure_ascii=False, default=str)
    return p


def read_snapshot(name: str) -> dict:
    with open(os.path.join(SNAP, name), encoding="utf-8") as fh:
        return json.load(fh)


def css() -> str:
    p = os.path.join(HERE, "style.css")
    return open(p, encoding="utf-8").read() if os.path.exists(p) else ""


def page(title: str, subtitle: str, body: str, footer: str) -> str:
    """The self-contained page shell.

    No fetch, own CSS, own copy of the data: it opens from file:// with no
    server, and what it shows is the run that produced it rather than whatever
    is on disk now. Rendered here in Python on purpose. A report whose whole
    purpose is to say what is wrong must not depend on JavaScript to say it.
    """
    return """<!doctype html>
<html lang="en-TH">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>%s</title>
<style>%s</style>
</head>
<body>
<main>
  <nav class="crumb"><span class="sep">&rsaquo;</span><span class="here">%s</span></nav>
  <h1>%s</h1>
  <p class="sub">%s</p>
  %s
  <div class="src">%s</div>
</main>
</body>
</html>
""" % (esc(title), css(), esc(title), esc(title), subtitle, body, footer)


def family_table(fam: dict) -> str:
    """One family as a heading and a check table. Used by every preview here."""
    label, kind = state_of(fam)
    rows = "".join(
        "<tr><td>%s</td><td>%s</td><td class=\"sm\">%s</td></tr>"
        % (mark(c), esc(c["name"]), esc(c["detail"])) for c in fam["checks"])
    return ('<h2 style="margin-top:26px">%s &nbsp;%s</h2>'
            '<p class="sub" style="margin-bottom:9px">%s</p>'
            '<table><thead><tr><th style="width:96px">check</th>'
            '<th style="width:240px">what</th><th>detail</th></tr></thead>'
            '<tbody>%s</tbody></table>'
            % (esc(fam["name"]), pill(label, kind), esc(fam["what"]), rows))


def verdict_note(report: dict) -> str:
    return ('<div class="note %s">%s &nbsp; %d error(s), %d warning(s), '
            '%d check(s) not run</div>'
            % ("fail" if report["errors"] else "pass",
               pill("%d error(s)" % report["errors"],
                    "fail" if report["errors"] else "pass"),
               report["errors"], report["warnings"], report["unverified_total"]))


# ------------------------------------------------------------------- the runner
def report_main(argv: list[str], *,
                tool: str,
                families: list[tuple[str, Callable[[], dict]]],
                run: Callable[[list[str]], dict],
                text: Callable[[dict], str],
                preview: Callable[[dict], str],
                snapshot: str,
                strict_supported: bool = True) -> int:
    """The one CLI shape every tool in this folder uses.

    Handles --json, --preview, --strict and family selection, writes the snapshot,
    writes the preview, and keeps chatter on stderr so stdout stays parseable.
    Returns the exit code: 1 on an error, 2 when a family could not run at all.
    """
    as_json = "--json" in argv
    want_preview = "--preview" in argv
    strict = "--strict" in argv
    wanted = [a for a in argv if not a.startswith("-")]
    if not wanted:
        wanted = [name for name, _ in families]
    unknown = [w for w in wanted if w not in {n for n, _ in families}]
    if unknown:
        print("unknown family: %s\nhave: %s, and flags: %s"
              % (", ".join(unknown), ", ".join(n for n, _ in families),
                 "--json --preview --strict" if strict_supported else "--json --preview"),
              file=sys.stderr)
        return 2

    report = run(wanted)
    print(json.dumps(report, indent=2, ensure_ascii=False, default=str) if as_json
          else text(report))

    p = write_snapshot(snapshot, report)
    print("  %s  %d b" % (os.path.relpath(p, HERE), os.path.getsize(p)), file=sys.stderr)
    if want_preview:
        pv = os.path.join(SNAP, tool + "-preview.html")
        with open(pv, "w", encoding="utf-8") as fh:
            fh.write(preview(report))
        print("  %s  %d b  (self-contained: opens with no server)"
              % (os.path.relpath(pv, HERE), os.path.getsize(pv)), file=sys.stderr)

    if report["errors"]:
        return 1
    if strict and (report["warnings"] or report["unverified_total"]):
        return 1
    if report["unverified_total"] and all(f["ok"] is None for f in report["families"]):
        return 2
    return 0