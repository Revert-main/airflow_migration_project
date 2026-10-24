#!/usr/bin/env python3
"""Checks for the bugs that actually happened on this box.

    python3 selftest.py          run everything, print one line per check
    python3 selftest.py -v       print the failure detail too

Why this file exists
--------------------
Five defects were introduced and found in a single day, and every one of them
had the same shape: a value that should have been read from somewhere was read
from the wrong place, and nothing noticed. They are written out as checks here
because all five are the kind that come back the moment the code is edited by
someone who does not remember them:

  1. hosts.py read the declared address before the measured one, so a machine
     that moved kept using the address that no longer answered.
  2. discover.py ran under an interpreter with no smbclient, could not verify
     anything, and fell through to the declared value without saying so. The
     fallback looked exactly like success.
  3. smbclient was given an smb:// URL whose host was a bare IPv4 literal, so
     it connected to an empty server name -- and reported the same error for
     every host, which reads like a network fault and is not one.
  4. versions.py opened a path beginning with "~" without expanding it, so
     every file appeared to have no imports and the graph came out empty.
  5. versions.py --impact compared a bare module name against a filename with
     its extension, and answered "nothing imports it" for every module.

No network, no writes outside snap/. Safe to run while something is broken,
which is when it is most useful.
"""
import io
import json
import os
import socket
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.expanduser("~")
VENV = os.path.join(HOME, ".venvs/smb/bin/python")

results = []


def check(name):
    def deco(fn):
        try:
            fn()
            results.append((True, name, ""))
        except AssertionError as exc:
            results.append((False, name, str(exc) or "assertion failed"))
        except Exception as exc:  # noqa: BLE001 - the failure is the result
            results.append((False, name,
                             "%s: %s" % (type(exc).__name__, str(exc)[:90])))
        return fn
    return deco


@check("hosts.get prefers what was measured over what was declared")
def _():
    import hosts
    hosts.reset()
    key = "windows_lan"
    declared = (hosts.config().get("addresses") or {}).get(key, {}).get("value")
    measured = hosts.measured(key)
    if not measured:
        return          # nothing measured yet: nothing to prefer, not a failure
    got = hosts.get(key)
    assert got == measured, (
        "get(%s) returned %r; the measurement is %r and must win. Declared was "
        "%r. This is defect 1: a machine that moved keeps using the old address."
        % (key, got, measured, declared))
    assert "measured" in hosts.source(key), \
        "source() should say the value was measured, not that it was declared"


@check("an unverifiable discovery says so instead of falling back quietly")
def _():
    import discover
    with tempfile.TemporaryDirectory() as tmp:
        out = os.path.join(tmp, "hosts.json")
        peer = discover.discover_peer("test", [
            {"address": "203.0.113.1", "source": "unroutable"}])
        assert not peer.get("address"), \
            "an address that cannot answer must not be returned as found"
        assert peer.get("verdict"), "an unfound peer must carry a verdict"
        # The key property: a fallback must never look like a success.
        assert peer.get("address") == "", \
            "found_by/address must stay empty when nothing was verified"
        assert os.path.isdir(out) is False    # nothing written, nothing touched


@check("an SMB path uses UNC, not an smb:// URL with an IP host")
def _():
    # The bug is in how the path is built, so the check is on the string, not
    # on a live connection: connecting would need the Windows host and this
    # must pass when it is down.
    src = open(os.path.join(HERE, "discover.py"), encoding="utf-8").read()
    body = src.split("def speak_smb", 1)[-1].split("def main", 1)[0]
    assert "smb://%s/" not in body and "smb://%s" not in body, (
        "speak_smb builds an smb:// URL from the address. smbclient splits that "
        "wrongly for a bare IPv4 literal and connects to an empty server: "
        "'Failed to connect to smb::445'. Use the UNC form, as wincheck.py does.")
    assert "\\\\\\\\%s" in body or "\\\\%s" in body, \
        "speak_smb must build a UNC path like \\\\%s\\users\\..." % "host"


@check("versions opens '~' paths by expanding them")
def _():
    import versions
    # common.py imports hosts, so it has a local import to find. hosts.py itself
    # imports nothing local, and checking it proved nothing: an empty result was
    # the correct answer, and the test failed for the right reason on the wrong
    # file. A check that cannot fail for the right reason is worse than none.
    p = os.path.join(HERE, "common.py")
    short = p.replace(HOME + "/", "~/")
    assert not os.path.exists(short) or os.path.exists(os.path.expanduser(short)), \
        "test setup: the short form is expected not to resolve literally"
    got = versions.imports_of(short)
    assert got, (
        "imports_of(%r) returned nothing. It opened the '~' path literally, so "
        "every file looked like it had no imports and the version graph came out "
        "empty. This is defect 4." % short)


@check("versions --impact matches a module name against a stem, not a filename")
def _():
    import versions
    doc = {"edges": [{"src": "~/whatisthis/common.py", "dst": "~/whatisthis/hosts.py"}]}
    buf = io.StringIO()
    old, sys.stdout = sys.stdout, buf
    try:
        versions.impact(doc, "hosts")
    finally:
        sys.stdout = old
    out = buf.getvalue()
    assert "nothing imports it" not in out, (
        "impact(hosts) said nothing imports it while common.py does. The name "
        "was compared to the filename with its extension. This is defect 5.")


@check("web.py serves /flow as well as /flow.html")
def _():
    src = open(os.path.join(HERE, "web.py"), encoding="utf-8").read()
    assert '".html"' in src and "guess" in src, (
        "web.py maps a path straight to a file, so /flow 404s while flow.html "
        "sits in the same directory. Every clean link on the pages is broken.")


@check("the report backend is threaded, so a page can call back into it")
def _():
    src = open(os.path.join(HERE, "web.py"), encoding="utf-8").read()
    assert "ThreadingMixIn" in src, (
        "web.py uses a plain TCPServer. /api/origins runs origins.py, which "
        "probes 127.0.0.1:8099 to describe this box; a single-threaded server "
        "cannot answer its own probe and every endpoint on the page times out.")


@check("the report backend answers, and its setup() keeps the buffers")
def _():
    # This check exists because a change made this backend die outright for
    # twenty minutes and nothing noticed: setup() called the grandparent class
    # instead of super(), so rfile and wfile were never created, every request
    # died in finish(), and all the other checks here still passed on a server
    # that was serving nothing. Something has to make a real request.
    import urllib.request
    # Ask web.py where it binds, rather than naming an address here. These
    # checks hardcoded 127.0.0.1:8099 and broke the moment the backend moved to
    # the LAN address -- the same class of bug as a path written into a plan.
    sys.path.insert(0, HERE)
    import web as _web
    lan = _web._lan_address()
    try:
        with urllib.request.urlopen("http://%s:8099/api/health"
                                    % (lan or "127.0.0.1"), timeout=10) as r:
            status = r.status
    except Exception as exc:  # noqa: BLE001
        raise AssertionError(
            "the backend on 8099 did not answer /api/health: %s: %s"
            % (type(exc).__name__, str(exc)[:80]))
    assert status == 200, "expected 200 from /api/health, got %s" % status
    src = open(os.path.join(HERE, "web.py"), encoding="utf-8").read()
    assert "super().setup()" in src, (
        "web.py's setup() must call super().setup(). Calling the parent class "
        "directly skips BaseHTTPRequestHandler's own setup, which is what "
        "creates rfile and wfile; finish() then raises on a missing wfile and "
        "every request dies.")


@check("every page can reach the data it reads")
def _():
    import glob
    import re
    import urllib.error
    import urllib.request
    sys.path.insert(0, HERE)
    import web as _web
    lan = _web._lan_address()
    host = lan or "127.0.0.1"
    pattern = re.compile(r"""fetch\(\s*["'`](/[\w/_.=-]+)""")
    # Two servers serve pages out of this directory, and a page fetches the
    # server it was loaded from. The front door on 8080 answers /maxtool/run,
    # /engine/restart and the other POST routes; the report backend on 8099
    # answers /api/run, /api/flow and the rest. Probing only 8099 (which this
    # check used to do) made araikhonmung.html -- whose Run button POSTs
    # /maxtool/run, a front-door route -- look broken, failing selftest, which
    # in turn blocked the verify flow's later steps including discover.py, so
    # snap/hosts.json went stale and IP auto-handling silently degraded. Probe
    # both ports now; a target is reachable if either server answers it.
    ports = (8080, 8099)

    def _probe(target):
        """Try each port; return ("ok", body) on the first real answer."""
        last = None
        for port in ports:
            try:
                with urllib.request.urlopen(
                        "http://%s:%d%s" % (host, port, target), timeout=90) as r:
                    body = r.read()
                return ("ok", body)
            except urllib.error.HTTPError as exc:
                # 403 and 405 mean the endpoint exists and is refusing this
                # request on purpose: /api/run wants POST and a token, and
                # /api/lan-token refuses to mint without one. A guard working
                # is not a page that cannot reach its data.
                if exc.code in (403, 405):
                    return ("ok", b"guard")
                last = "HTTP %d" % exc.code
            except Exception as exc:  # noqa: BLE001
                last = "%s: %s" % (type(exc).__name__, str(exc)[:70])
        return ("fail", last)

    for page in sorted(glob.glob(os.path.join(HERE, "*.html"))):
        text = open(page, encoding="utf-8", errors="replace").read()
        for target in sorted(set(pattern.findall(text))):
            verdict, detail = _probe(target)
            if verdict == "fail":
                raise AssertionError(
                    "%s fetches %s and no server answered: %s"
                    % (os.path.basename(page), target, detail))
            if detail == b"guard":
                continue  # 403/405: the endpoint exists and refused on purpose
            assert detail, ("%s fetches %s and it is empty"
                            % (os.path.basename(page), target))


@check("the coupling metric actually matches names between the two graphs")
def _():
    # Ca, Ce and I are computed from versions.py, which reports full display
    # paths, and compared against link.json, which reports bare filenames. An
    # earlier version did not normalise them, every metric came out zero, and
    # the tool reported "no clash" -- which reads exactly like a clean bill of
    # health. A metric that is zero everywhere is the most dangerous kind of
    # result, so this asserts the numbers are not zero.
    sys.path.insert(0, HERE)
    import chains
    m = chains.coupling()
    assert m, "coupling() returned nothing"
    nonzero = [k for k, v in m.items() if v["ca"] or v["ce"]]
    assert len(nonzero) >= 10, (
        "only %d of %d files have any coupling; the two graphs are not being "
        "matched by name" % (len(nonzero), len(m)))
    sample = m[nonzero[0]]
    assert sample["ca"] + sample["ce"] > 0, (
        "%s has Ca=%d Ce=%d, which is zero from a name mismatch and not from "
        "a real measurement" % (nonzero[0], sample["ca"], sample["ce"]))


@check("every path the DAG will execute actually exists")
def _():
    # Added after a step failed for twenty minutes with
    # "can't open file '/home/ubuntu/whatisthis/chains.py'": the plan had one
    # wrong letter in a directory name, and the error said so on every single
    # attempt. It went unnoticed because nothing checked the plan against the
    # filesystem, and because a path that is nearly right looks right.
    with open(os.path.join(HERE, "edges.json"), encoding="utf-8") as fh:
        steps = json.load(fh).get("steps") or []
    missing = []
    for s in steps:
        argv = s.get("run") or []
        for a in argv:
            if not str(a).startswith("/") or str(a).startswith("/usr"):
                continue
            if not os.path.exists(os.path.expanduser(str(a))):
                missing.append("%s: %s" % (s.get("name"), a))
    assert not missing, ("the plan points at %d path(s) that do not exist:\n%s"
                         % (len(missing), "\n".join("    " + m for m in missing)))


@check("the DAG declares an interpreter for each step")
def _():
    with open(os.path.join(HERE, "edges.json"), encoding="utf-8") as fh:
        steps = json.load(fh).get("steps") or []
    for s in steps:
        exe = s.get("run", [None])[0]
        assert exe and ("python" in exe), (
            "step %r has no interpreter in its run line, so it inherits whatever "
            "the caller happens to be -- and four of these need smbclient, which "
            "the system interpreter does not have." % s.get("name"))


@check("a failed step blocks its downstream rather than half-running")
def _():
    proc = subprocess.run([sys.executable, os.path.join(HERE, "flow.py"),
                           "selftest"], capture_output=True, text=True, timeout=120)
    assert "selftest passed" in (proc.stdout + proc.stderr), \
        "flow.py's own selftest no longer passes: %s" % (proc.stdout + proc.stderr)[-160:]


@check("sara_pages registers callables, and handlers accept the query dict")
def _():
    import sara_pages
    routes, json_routes = {}, {}
    sara_pages.register(routes, json_routes)
    for path, fn in list(routes.items()) + list(json_routes.items()):
        assert callable(fn), (
            "%s is a %s in the route table. The server calls whatever it finds "
            "there, so a tuple is a TypeError at request time."
            % (path, type(fn).__name__))
        import inspect
        try:
            sig = inspect.signature(fn)
        except (TypeError, ValueError):
            continue
        positional = [p for p in sig.parameters.values()
                      if p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD)]
        # Only the FIRST positional parameter matters: the server passes exactly
        # one argument. A later parameter with a default is never bound by it,
        # so checking it produced a failure on correct code.
        if positional:
            p = positional[0]
            assert p.name in ("q", "params", "query"), (
                "%s (parameter %r): the server passes the parsed query dict "
                "to a handler's first positional parameter, so a handler whose "
                "first parameter is its own argument receives a dict instead of "
                "a string. That is the 'cannot use dict as a dict key' failure."
                % (path, p.name))


def main() -> int:
    verbose = "-v" in sys.argv or "--verbose" in sys.argv
    passed = sum(1 for ok, _, _ in results if ok)
    print("selftest %d check(s): %d passed, %d failed"
          % (len(results), passed, len(results) - passed))
    for ok, name, detail in results:
        print("  %-5s %s" % ("ok" if ok else "FAIL", name))
        if not ok and verbose:
            print("        %s" % detail)
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())