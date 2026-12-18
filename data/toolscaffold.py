#!/usr/bin/env python3
r"""toolscaffold — build a missing tool and make it usable on every machine.

Why
---
tool_gap_dag.py measures the registry against reality and writes
`data/tool_gaps.json`: a list of concrete gaps (DEAD / DRIFT / UNREGISTERED).
Detecting a gap is only half of "self-extending"; this is the other half. Given
a gap — or an explicit request — it:

  1. generates a working MCP server from the proven stdio template (the same
     one-line-per-JSON-message, EOF-safe loop that every working server here
     uses, e.g. win_code_mcp.py:645),
  2. registers the tool in `data/tool_registry.json` with a real `probe` and
     `expected_tools`,
  3. wires the server into each target machine's live `opencode.json` — handling
     BOTH config shapes (`mcp.servers` on Windows/WSL, bare `mcp.*` on the VM),
  4. verifies the result by launching the new server and doing a real MCP
     handshake, so it never registers a tool it did not just prove works.

The generated server is deliberately small but real: it starts, answers
`initialize` + `tools/list` + `tools/call`, and ships a `selftest`. A bot fills
in the tool bodies. The point is that the *plumbing* — the part that is easy to
get subtly wrong and that makes a tool silently dead — is correct by construction.

Nothing here deletes. Re-wiring an existing config entry is refused unless
--force, because overwriting a machine's opencode.json is how a working tool
disappears.

Usage
-----
    python toolscaffold.py gaps                      # show the pending gaps
    python toolscaffold.py new <name> \
        --desc "..." --machines windows,wsl,vm \
        --tool <toolname> "description"             # scaffold a new server
    python toolscaffold.py wire <name> --machines vm # register + wire only
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REGISTRY = HERE / "tool_registry.json"
GAPS = HERE / "tool_gaps.json"
PROJECT_ROOT = HERE.parent

MACHINES = ("windows", "wsl", "vm")

# Where each machine keeps its opencode.json, its shape, and how to reach it to
# run a command NATIVELY on that machine.
#
# Two facts are encoded here that are easy to get wrong:
#
#   shape   Windows/WSL use `mcp.servers.<name>`; the VM uses bare `mcp.<name>`.
#           Writing the wrong shape registers a server in a place opencode never
#           reads — it looks registered and is actually dead.
#
#   reach   A config path like `/home/this-project/...` is NOT a valid Windows
#           path: opening it with pathlib writes to `<cwd-drive>\home\...` and
#           silently creates a bogus file while the real config is untouched.
#           So remote configs are only ever edited by running a tiny python
#           script ON that machine (see wire_machine). "local" = edit in place.
MACHINES_META = {
    # machine: (config path ON that machine, shape, reach)
    "windows": (r"F:/Users/User/.config/opencode/opencode.json", "wrapped", "local"),
    "wsl": ("/home/this-project/.config/opencode/opencode.json", "wrapped", "wsl"),
    "vm": ("/home/mint/.config/opencode/opencode.json", "direct", "vm"),
}

# The generated server's stdio entrypoint command per machine. The file is
# written to the Windows project and referenced by each machine's python.
SERVER_FILENAME = "{name}_mcp.py"

# Where a generated server is copied so the VM can reach it (the VM cannot see
# the Windows C: drive; it needs its own copy under /home/mint).
VM_SERVER_DIR = "/home/mint/.local/share/mcp"


def _wsl_path(win_path):
    """A Windows C:/... path as seen from inside WSL: /mnt/c/...."""
    p = str(win_path).replace("\\", "/")
    if len(p) >= 2 and p[1] == ":":
        p = "/mnt/" + p[0].lower() + p[2:]
    return p


def run_on(reach, code, timeout=60):
    """Run python `code` natively on a machine. Returns (stdout, stderr, rc).

    Mirrors toolscan.run_on: the code is streamed over ssh/wsl stdin into a temp
    file (the VM .bashrc banner corrupts a file written in the same stream, so
    the write happens under the outer non-login shell) and then executed.
    """
    remote = ("cat > /tmp/_toolwire.py; python3 /tmp/_toolwire.py; "
              "rc=$?; rm -f /tmp/_toolwire.py; exit $rc")
    if reach == "wsl":
        full = ["wsl", "-d", "Ubuntu-26.04", "-e", "bash", "-c", remote]
    elif reach == "vm":
        full = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10",
                "ubuntu-vm", "bash", "-c", remote]
    else:
        raise ValueError("run_on is for remote machines only, got %r" % reach)
    try:
        p = subprocess.run(full, input=code, capture_output=True, text=True,
                           timeout=timeout)
        return p.stdout, p.stderr, p.returncode
    except subprocess.TimeoutExpired:
        return "", "timeout after %ss" % timeout, 124


def log(*a):
    sys.stderr.write("[toolscaffold] " + " ".join(str(x) for x in a) + "\n")
    sys.stderr.flush()


# --------------------------------------------------------------------------- #
# The generated server. This is a template string, not a file on disk: it is
# rendered per-tool so the name, description and tool stubs are baked in.
# --------------------------------------------------------------------------- #
SERVER_TEMPLATE = '''#!/usr/bin/env python3
r"""{description}

Generated by toolscaffold.py on {stamp}. The plumbing — the stdio loop, the
initialize/tools-list/tools-call dispatch, and a selftest — is the same shape
as every working MCP server on this machine (see win_code_mcp.py:645). Fill in
the tool bodies; the transport is already correct.

Tools
-----
{tool_doc}
"""

import json
import sys
import time

PROTOCOL = "2024-11-05"
NAME = "{name}"
VERSION = "0.1.0"


def log(*a):
    sys.stderr.write("[{name}] " + " ".join(str(x) for x in a) + "\\n")
    sys.stderr.flush()


def text(s):
    return {{"content": [{{"type": "text", "text": "" if s is None else str(s)}}]}}


def fail(msg):
    return {{"content": [{{"type": "text", "text": "error: " + str(msg)}}],
            "isError": True}}


def t_ping(args):
    """Health probe. Proves the server is alive without touching anything."""
    return text("pong from {name} at " + time.strftime("%Y-%m-%dT%H:%M:%S"))


TOOLS = [
{tool_entries}
]


def handle(req):
    """One request in, one response out. The loop is in main()."""
    out = {{"jsonrpc": "2.0", "id": req.get("id")}}
    if req.get("method") == "initialize":
        out["result"] = {{"protocolVersion": PROTOCOL,
                         "capabilities": {{"tools": {{}}}},
                         "serverInfo": {{"name": NAME, "version": VERSION}}}}
    elif req.get("method") == "tools/list":
        out["result"] = {{"tools": [
            {{k: v for k, v in t.items() if k != "handler"}} for t in TOOLS]}}
    elif req.get("method") == "tools/call":
        params = req.get("params") or {{}}
        name = params.get("name")
        args = params.get("arguments") or {{}}
        tool = next((t for t in TOOLS if t["name"] == name), None)
        if not tool:
            out["result"] = fail("no such tool: %r. Available: %s"
                                 % (name, ", ".join(t["name"] for t in TOOLS)))
        else:
            t0 = time.time()
            try:
                out["result"] = tool["handler"](args)
            except Exception as exc:  # noqa: BLE001 - a tool must not kill the server
                out["result"] = fail("%s: %s" % (type(exc).__name__, exc))
            log("%s took %.1fs" % (name, time.time() - t0))
    else:
        out["result"] = {{}}
    return out


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "--selftest":
        return selftest()
    # One JSON message per line, forever. NOT sys.stdin.read(): that waits for an
    # EOF that never comes under opencode, which keeps stdin open for the life of
    # the server, so `initialize` is never answered and the client times out.
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except ValueError:
            continue
        try:
            out = handle(req)
        except Exception as exc:  # noqa: BLE001 - never die on one bad request
            out = {{"jsonrpc": "2.0", "id": req.get("id"),
                   "result": fail("%s: %s" % (type(exc).__name__, exc))}}
        sys.stdout.write(json.dumps(out) + "\\n")
        sys.stdout.flush()
    return 0


def selftest():
    print("server          :", NAME, VERSION)
    print("tool count      :", len(TOOLS))
    print("tools           :", ", ".join(t["name"] for t in TOOLS))
    for t in TOOLS:
        try:
            r = t["handler"]({{}})
            ok = not r.get("isError")
        except Exception as e:  # noqa: BLE001
            ok, r = False, str(e)
        print("  %-14s %s" % (t["name"], "OK" if ok else "FAIL " + str(r)[:60]))
    return 0


if __name__ == "__main__":
    sys.exit(main() or 0)
'''


def render_server(name, description, tool_names):
    """Render the server source for a tool with the given sub-tool names."""
    entries = []
    doc_lines = []
    # Always ship ping, then one stub per requested tool.
    all_tools = ["ping"] + [t for t in tool_names if t != "ping"]
    for tn in all_tools:
        fn = "t_" + re.sub(r"[^0-9a-zA-Z_]", "_", tn)
        entries.append(
            '    {\n'
            '        "name": %r,\n'
            '        "description": %r,\n'
            '        "inputSchema": {"type": "object", "properties": {}},\n'
            '        "handler": lambda a: text("%s: implement me"),\n'
            '    },' % (tn, "Stub tool %r on %s — fill in the body." % (tn, name), tn)
        )
        doc_lines.append("  - %s" % tn)
    return SERVER_TEMPLATE.format(
        name=name,
        description=description,
        stamp=time.strftime("%Y-%m-%d %H:%M:%S"),
        tool_doc="\n".join(doc_lines),
        tool_entries="\n".join(entries),
    ), all_tools


# --------------------------------------------------------------------------- #
# Read/write the machine configs, handling both shapes.
# --------------------------------------------------------------------------- #
def _load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def wire_machine(name, machine, command, env=None, force=False, dry=False):
    """Add or update one server entry in a machine's opencode.json.

    Local (windows): edit the file in place with pathlib.
    Remote (wsl, vm): run a small python script ON that machine — a config path
    like /home/this-project/... is not a valid Windows path, so pathlib would
    write a bogus <cwd-drive>\\home\\... file and leave the real config untouched.

    Returns a status string. Refuses to overwrite an existing different entry
    unless force — silently replacing a working tool is how one goes missing.
    """
    if machine not in MACHINES_META:
        return "SKIP %s: unknown machine" % machine
    config_path, shape, reach = MACHINES_META[machine]

    entry = {"type": "local", "command": list(command)}
    if env:
        entry["env"] = dict(env)

    if dry:
        return "DRY %s: would set %r in %s (shape=%s)" % (
            machine, name, config_path, shape)

    if reach == "local":
        path = Path(config_path.replace("/", os.sep))
        if not path.exists():
            return "SKIP %s: no config at %s" % (machine, path)
        try:
            cfg = json.loads(path.read_text(encoding="utf-8"))
        except ValueError as e:
            return "SKIP %s: config not valid JSON (%s)" % (machine, e)
        block = cfg.setdefault("mcp", {}).setdefault("servers", {})
        if name in block and block[name] != entry and not force:
            return ("REFUSE %s: %r exists with a different definition "
                    "(use --force)" % (machine, name))
        if block.get(name) == entry:
            return "SAME %s: %r already correct" % (machine, name)
        block[name] = entry
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
        tmp.replace(path)
        return "WIRED %s: %r -> %s (shape=wrapped)" % (machine, name, path)

    # Remote: send an edit script that runs on the target machine.
    script = _remote_edit_script(config_path, shape, name, entry, force)
    out, err, rc = run_on(reach, script)
    line = next((l.strip() for l in reversed(out.splitlines())
                 if l.startswith(("WIRED", "SAME", "REFUSE", "SKIP"))), None)
    if rc == 0 and line:
        return "%s (%s)" % (line, machine)
    if line:
        return "%s (%s)" % (line, machine)
    return "FAIL %s: rc=%s out=%r err=%r" % (
        machine, rc, (out or "").strip()[:160], (err or "").strip()[:160])


def _remote_edit_script(config_path, shape, name, entry, force):
    """Python source to run on a remote machine: load config, set entry, save.

    Self-contained so it survives the stdin->file transport — no nested shell
    quoting of the JSON payload.
    """
    entry_json = json.dumps(entry)
    if shape == "wrapped":
        ensure = "block = cfg.setdefault('mcp', {}).setdefault('servers', {})"
    else:
        ensure = "block = cfg.setdefault('mcp', {})"
    return (
        "import json, os, sys\n"
        "p = {path!r}\n"
        "cfg = {{}}\n"
        "if os.path.exists(p):\n"
        "    try:\n"
        "        with open(p, encoding='utf-8') as f:\n"
        "            cfg = json.load(f)\n"
        "    except ValueError as e:\n"
        "        print('SKIP config not valid JSON:', e); sys.exit(1)\n"
        "{ensure}\n"
        "entry = json.loads({entry!r})\n"
        "old = block.get({name!r})\n"
        "if old is not None and old != entry and not {force}:\n"
        "    print('REFUSE {name} exists with a different definition "
        "(use --force)'); sys.exit(2)\n"
        "if old == entry:\n"
        "    print('SAME {name} already correct'); sys.exit(0)\n"
        "block[{name!r}] = entry\n"
        "os.makedirs(os.path.dirname(p), exist_ok=True)\n"
        "tmp = p + '.tmp'\n"
        "with open(tmp, 'w', encoding='utf-8') as f:\n"
        "    json.dump(cfg, f, indent=2)\n"
        "os.replace(tmp, p)\n"
        "print('WIRED {name} ->', p)\n"
    ).format(path=config_path, ensure=ensure, entry=entry_json,
             name=name, force=bool(force))


def register_tool(name, description, machines, command_for, expected):
    """Add/refresh the tool in the master registry."""
    reg = _load_json(REGISTRY)
    reg.setdefault("tools", {})[name] = {
        "kind": "mcp",
        "description": description,
        "machines": command_for,
        "probe": "mcp",
        "expected_tools": expected,
    }
    reg["updated"] = time.strftime("%Y-%m-%d")
    REGISTRY.write_text(json.dumps(reg, indent=2), encoding="utf-8")
    log("registered %r in %s" % (name, REGISTRY))


# --------------------------------------------------------------------------- #
# Verification: launch the new server and do a real handshake.
# --------------------------------------------------------------------------- #
def verify_local(python, server_path, expected):
    """Launch the generated server locally and do initialize + tools/list."""
    msgs = [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
    ]
    inp = "\n".join(json.dumps(m) for m in msgs) + "\n"
    try:
        p = subprocess.run(
            [python, str(server_path)], input=inp, capture_output=True,
            text=True, timeout=20, cwd=str(server_path.parent),
        )
    except Exception as e:  # noqa: BLE001
        return False, "launch failed: %s" % e
    tools = None
    for line in p.stdout.splitlines():
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            o = json.loads(line)
        except ValueError:
            continue
        if o.get("id") == 2:
            tools = [t.get("name") for t in o.get("result", {}).get("tools", [])]
    if tools is None:
        return False, "no tools/list reply: %s" % (p.stderr or p.stdout)[:200]
    missing = [t for t in expected if t not in tools]
    if missing:
        return False, "missing expected tools: %s (got %s)" % (missing, tools)
    return True, tools


# --------------------------------------------------------------------------- #
# Commands
# --------------------------------------------------------------------------- #
def cmd_gaps(_args):
    if not GAPS.exists():
        print("no gaps queue at %s — run tool_gap_dag or toolscan first" % GAPS)
        return 1
    q = _load_json(GAPS)
    print("gaps generated %s  (%s)" % (q.get("generated"), q.get("counts")))
    if not q.get("gaps"):
        print("  no gaps: registry and reality agree")
        return 0
    for g in q["gaps"]:
        print("  [%s] %s/%s — %s" % (g["kind"], g["machine"], g["tool"], g["detail"]))
    return 1


def cmd_new(args):
    name = args.name
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", name):
        print("tool name must be lowercase kebab-case, got %r" % name)
        return 2
    machines = [m.strip() for m in args.machines.split(",") if m.strip() in MACHINES_META]
    if not machines:
        print("no valid machines in %r (choose from %s)" % (args.machines, ",".join(MACHINES)))
        return 2
    tool_names = [t for t in (args.tools or []) if t]

    src, all_tools = render_server(name, args.desc, tool_names)
    fname = SERVER_FILENAME.format(name=name.replace("-", "_"))

    # Write the server file into the Windows project data/ dir (the master home).
    out_path = HERE / fname
    if out_path.exists() and not args.force:
        print("REFUSE: %s exists (use --force)" % out_path)
        return 1

    if args.dry:
        print("DRY: would write server %s, register %r, then wire: %s"
              % (out_path, name, args.machines))
        print("DRY: generated tools would be %s" % (["ping"] + tool_names))
        return 0

    out_path.write_text(src, encoding="utf-8")
    log("wrote server: %s" % out_path)

    # Compile-check it before registering anything.
    py_compile = subprocess.run(
        [args.python, "-m", "py_compile", str(out_path)],
        capture_output=True, text=True,
    )
    if py_compile.returncode != 0:
        print("GENERATED SERVER DOES NOT COMPILE:\n%s" % py_compile.stderr)
        return 1

    # Verify by real handshake (local machine path only — the file lives here).
    ok, info = verify_local(args.python, out_path, all_tools)
    print("verify handshake: %s -> %s" % ("OK" if ok else "FAIL", info))
    if not ok:
        return 1

    # Build per-machine command + registry entry.
    #
    # The server source lives on Windows; each machine references it by the path
    # it sees. WSL reads C:\... as /mnt/c/... (via _wsl_path — a naive
    # .replace("C:/","") never matches a backslash string and yields the dead
    # /mnt/c/C:/... path that made disk-health look registered but fail). The VM
    # cannot see the Windows drive at all, so the file is copied there.
    command_for = {}
    win_server = str(out_path)
    for machine in machines:
        if machine == "windows":
            command_for[machine] = {"command": [args.python, win_server]}
        elif machine == "wsl":
            command_for[machine] = {
                "command": ["/usr/bin/python3", _wsl_path(win_server)],
            }
        else:  # vm — copy the server onto the VM, then reference the local path.
            vm_dest = "%s/%s" % (VM_SERVER_DIR, fname)
            command_for[machine] = {
                "command": ["{env:WT_PY}", vm_dest],
            }

    register_tool(name, args.desc, machines, command_for, all_tools)

    for machine in machines:
        cf = command_for[machine]
        # The VM needs the actual file, not just a config entry pointing at it.
        if machine == "vm" and not args.dry:
            copied = _copy_to_vm(out_path, fname)
            print("  %s" % copied)
        print("  " + wire_machine(name, machine, cf["command"], cf.get("env"),
                                  force=args.force, dry=args.dry))

    print("\nnext: re-run toolscan.py to confirm the new tool probes green on "
          "every machine it was wired to.")
    return 0


def _copy_to_vm(src_path, fname):
    """Copy a generated server file onto the VM at VM_SERVER_DIR/fname.

    The VM has no view of the Windows C: drive, so a config entry pointing at
    /home/mint/.local/share/mcp/<file> is dead unless the file is actually there.
    The source is passed as a base64 literal inside the script so it survives the
    stdin->file transport (the script itself consumes stdin, so the payload
    cannot ride on the same stream).
    """
    import base64
    payload = base64.b64encode(src_path.read_bytes()).decode("ascii")
    script = (
        "import os, base64\n"
        "dest = %r\n"
        "os.makedirs(os.path.dirname(dest), exist_ok=True)\n"
        "raw = base64.b64decode(%r)\n"
        "with open(dest, 'wb') as f:\n"
        "    f.write(raw)\n"
        "print('COPIED ->', dest, len(raw), 'bytes')\n"
        % (VM_SERVER_DIR + "/" + fname, payload)
    )
    out, err, rc = run_on("vm", script, timeout=60)
    line = next((l.strip() for l in reversed(out.splitlines())
                 if l.startswith("COPIED")), None)
    if rc == 0 and line:
        return line
    return "COPY-FAIL vm: rc=%s err=%r" % (rc, (err or out or "").strip()[:160])


def cmd_wire(args):
    machines = [m.strip() for m in args.machines.split(",") if m.strip() in MACHINES_META]
    reg = _load_json(REGISTRY)
    tdef = reg["tools"].get(args.name)
    if not tdef:
        print("tool %r not in registry — run 'new' first" % args.name)
        return 1
    for machine in machines:
        md = tdef["machines"].get(machine)
        if not md:
            print("  SKIP %s: no entry for %r in registry" % (machine, args.name))
            continue
        # The VM config references a local copy of the server; wire without it
        # leaves a dead entry pointing at a file that was never placed there.
        if machine == "vm" and not args.dry:
            fname = Path(md["command"][-1]).name
            local = HERE / fname
            if local.exists():
                print("  " + _copy_to_vm(local, fname))
            else:
                print("  SKIP vm copy: no local source %s" % local)
        print("  " + wire_machine(args.name, machine, md["command"], md.get("env"),
                                  force=args.force, dry=args.dry))
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("gaps", help="show the pending gaps queue")

    n = sub.add_parser("new", help="scaffold a new MCP tool")
    n.add_argument("name")
    n.add_argument("--desc", required=True)
    n.add_argument("--machines", default="windows,wsl,vm")
    n.add_argument("--tools", nargs="*", help="sub-tool names to stub (ping always added)")
    n.add_argument("--python", default=str(PROJECT_ROOT / ".venv" / "Scripts" / "python.exe"))
    n.add_argument("--force", action="store_true")
    n.add_argument("--dry", action="store_true")

    w = sub.add_parser("wire", help="(re)register a registry tool into machine configs")
    w.add_argument("name")
    w.add_argument("--machines", default="windows,wsl,vm")
    w.add_argument("--force", action="store_true")
    w.add_argument("--dry", action="store_true")

    args = ap.parse_args()
    if args.cmd == "gaps":
        return cmd_gaps(args)
    if args.cmd == "new":
        return cmd_new(args)
    if args.cmd == "wire":
        return cmd_wire(args)
    return 2


if __name__ == "__main__":
    sys.exit(main())

# time: real 2026-12-16T04:04:06.448Z  |  warped 2026-12-16T04:04:31.679Z (+00:00:17.015)  |  5.0x  |  saved 17.015s  |  real 00:00:08.508  |  modelled 00:00:25.523  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
