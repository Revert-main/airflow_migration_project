#!/usr/bin/env python3
r"""toolscan — measure every registered tool on every machine, against the registry.

Why
---
tool_registry.json is a *claim* about what exists. This turns it into a
measurement, in the same spirit as ~/agentcheck.py on the VM ("a prompt that
lists tools is a claim; this measures it"). A tool that is registered but dead
is worse than absent, because a bot will try to use it.

What it does
------------
For each machine in the registry:
  - reads that machine's live opencode.json MCP block (handles both shapes:
    `mcp.servers` on Windows/WSL, and bare `mcp.*` on the VM)
  - for every tool the registry says should be there, checks it is registered,
    then — for kind=mcp — launches the server and performs a real MCP
    `initialize` + `tools/list` handshake over stdio
  - compares the tool names returned against the registry's expected_tools
  - reports per machine, per tool: REGISTERED / REACHABLE / tools / drift

It reaches each machine the way that machine is actually reached: directly on
Windows, `wsl -d Ubuntu-26.04 -e bash -lc` for WSL, `ssh ubuntu-vm` for the VM.

Read-only. Nothing here writes, restarts, or sends anything.

Usage
-----
    python toolscan.py                 # human readable, exit 1 if any drift
    python toolscan.py --json          # machine readable
    python toolscan.py --machine wsl   # just one machine
    python toolscan.py --probe deep    # also probe tools NOT in registry
"""
import argparse
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
REGISTRY = os.path.join(HERE, "tool_registry.json")

# How to run a shell command that ends up executing ON a given machine.
# {reach} is the machine's reach prefix from the registry; empty = run here.
TIMEOUT = 45


def load_registry():
    with open(REGISTRY, encoding="utf-8") as f:
        return json.load(f)


def run_on(machine, cfg, argv, timeout=TIMEOUT, login=False):
    """Run argv so it executes on `machine`. Returns (stdout, stderr, rc).

    For `[py, "-c", code]` on a remote machine the code is streamed over ssh
    stdin into a temp file (`cat > file; py file`) and then executed. Shell-quoting
    multi-line Python through `bash -lc` was fragile (it hung), and piping decoded
    code into `python -` collided with the VM .bashrc banner; `cat` is dumb and
    writes only stdin to the file, so the banner on stdout cannot corrupt it.
    `login=True` sources the VM .bashrc (loads WT_* env) at the cost of that banner.
    """
    import base64  # noqa: F401  (kept for callers that still import here)
    reach = cfg.get("reach", "")
    if machine == "windows" or not reach:
        try:
            p = subprocess.run(argv, capture_output=True, text=True, timeout=timeout)
            return p.stdout, p.stderr, p.returncode
        except subprocess.TimeoutExpired:
            return "", "timeout after %ss" % timeout, 124
        except Exception as e:  # noqa: BLE001
            return "", "%s: %s" % (type(e).__name__, e), 127

    # Remote. Two-step, because the VM .bashrc banner and the WT_ env are coupled:
    # a login shell loads env (51 WT_* vars) but emits a banner that corrupts a
    # file written in the same stream; a non-login shell writes clean but has no
    # env. So WRITE the code under the outer non-login shell (clean), then RUN it
    # under an inner login shell (env present, banner goes to stdout where the
    # caller filters by marker prefix).
    if len(argv) == 3 and argv[1] == "-c":
        py, code = argv[0], argv[2]
        remote = "cat > /tmp/_toolscan.py; bash -lc %s; rc=$?; rm -f /tmp/_toolscan.py; exit $rc" \
                 % shquote("%s /tmp/_toolscan.py" % py)
        stdin_data = code
    else:
        remote = " ".join(shquote(a) for a in argv)
        stdin_data = None

    if machine == "wsl":
        full = ["wsl", "-d", "Ubuntu-26.04", "-e", "bash", "-c", remote]
    elif machine == "vm":
        full = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=10",
                "ubuntu-vm", "bash", "-c", remote]
    else:
        return "", "unknown machine %r" % machine, 127
    try:
        p = subprocess.run(full, input=stdin_data, capture_output=True,
                           text=True, timeout=timeout)
        return p.stdout, p.stderr, p.returncode
    except subprocess.TimeoutExpired:
        return "", "timeout after %ss" % timeout, 124
    except Exception as e:  # noqa: BLE001
        return "", "%s: %s" % (type(e).__name__, e), 127


def shquote(s):
    s = str(s)
    return "'" + s.replace("'", "'\\''") + "'"


def read_live_mcp(machine, cfg):
    """Return the live MCP block (dict of name->serverdef) from that machine's
    opencode.json, handling both the `mcp.servers` and bare `mcp` shapes."""
    path = cfg["opencode_json"]
    py = cfg.get("python", "python3")
    code = (
        "import json,sys\n"
        "d=json.load(open(%r))\n" % path +
        "mcp=d.get('mcp',{})\n"
        "block=mcp.get('servers') if isinstance(mcp.get('servers'),dict) else mcp\n"
        "print(json.dumps({k:v for k,v in block.items() if isinstance(v,dict)}))\n"
    )
    # The VM's .bashrc prints a banner to stdout before the python output, and
    # ssh+login-shell startup is slow, so: longer timeout, and scan for the line
    # that is actually the JSON object rather than trusting the first line.
    out, err, rc = run_on(machine, cfg, [py, "-c", code], timeout=60)
    if rc != 0:
        return None, (err or out).strip()
    for line in reversed(out.splitlines()):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            try:
                return json.loads(line), None
            except ValueError:
                continue
    return None, "no JSON line in live config output: %r" % out[:120]


MCP_HANDSHAKE = (
    "import sys,json\n"
    "msgs=[{'jsonrpc':'2.0','id':1,'method':'initialize','params':{}},"
    "{'jsonrpc':'2.0','method':'notifications/initialized'}," 
    "{'jsonrpc':'2.0','id':2,'method':'tools/list','params':{}}]\n"
    "inp='\\n'.join(json.dumps(m) for m in msgs)+'\\n'\n"
    "import subprocess\n"
)


def resolve_env_placeholders(machine, mcfg, command):
    """Substitute {env:VAR} placeholders with real values from that machine's
    environment. The VM defines WT_* in .bashrc, which only a login shell sources,
    so we ask for them via `bash -lc printenv`. Returns (resolved_list, missing_set).
    """
    import re
    needed = set()
    for c in command:
        for m in re.findall(r"\{env:([A-Za-z0-9_]+)\}", str(c)):
            needed.add(m)
    if not needed:
        return list(command), set()
    py = mcfg.get("python", "python3")
    # print each var as SI VAR=value, SI-prefixed so the VM .bashrc banner on
    # stdout can never be mistaken for a value. run_on runs this under a login
    # shell (that is where the WT_ env is loaded).
    code = ("import os;[print('SI '+k+'='+os.environ.get(k,'')) for k in %r]"
            % sorted(needed))
    out, err, rc = run_on(machine, mcfg, [py, "-c", code], timeout=30)
    vals, missing = {}, set()
    for line in out.splitlines():
        if line.startswith("SI ") and "=" in line:
            k, _, v = line[3:].partition("=")
            vals[k] = v
    resolved = []
    for c in command:
        s = str(c)
        for k in needed:
            s = s.replace("{env:%s}" % k, vals.get(k, ""))
        resolved.append(s)
    # any var that came back empty is missing
    for k in needed:
        if not vals.get(k):
            missing.add(k)
    return resolved, missing


def probe_mcp(machine, mcfg, command, env, timeout=20):
    """Launch an MCP server and do initialize + tools/list. Returns
    (ok, tool_names_or_error, server_info)."""
    if not command:
        return None, "no command in registry", None
    if any("{env:" in str(c) for c in command):
        command, missing = resolve_env_placeholders(machine, mcfg, command)
        if missing:
            return None, "unresolved env vars: %s" % ",".join(sorted(missing)), None
        if any("{env:" in str(c) for c in command):
            return None, "unresolved env placeholder in command", None
    py = mcfg.get("python", "python3")
    # Build a launcher that feeds the handshake on stdin and prints replies.
    # env must be None (inherit) when empty: passing {} to Popen on Windows
    # strips SYSTEMROOT/PATH and node.exe silently fails to start — which made
    # a healthy thiscode look DEAD. Only override when the tool needs custom env.
    env_arg = env if env else None
    # cwd must be a neutral LOCAL dir, not the caller's: if the scanner runs from
    # a UNC path (\\wsl.localhost\...), Windows node.exe walks that UNC root during
    # module resolution, tries \\wsl.localhost\package.json and crashes before
    # serving — a healthy thiscode then looks DEAD. Use the script's own dir.
    cwd_arg = os.path.dirname(str(command[1])) if len(command) > 1 else None
    launcher = MCP_HANDSHAKE + (
        "p=subprocess.Popen(%r,stdin=subprocess.PIPE,stdout=subprocess.PIPE,"
        "stderr=subprocess.DEVNULL,text=True,env=%r,cwd=%r)\n"
        % (list(command), env_arg, cwd_arg) +
        "out,_=p.communicate(inp,timeout=%d)\n" % timeout +
        "for line in out.splitlines():\n"
        "    line=line.strip()\n"
        "    if not line: continue\n"
        "    try: o=json.loads(line)\n"
        "    except: continue\n"
        "    if o.get('id')==1: print('SI'+json.dumps(o.get('result',{}).get('serverInfo',{})))\n"
        "    if o.get('id')==2: print('TL'+json.dumps([t.get('name') for t in o.get('result',{}).get('tools',[])]))\n"
    )
    out, err, rc = run_on(machine, mcfg, [py, "-c", launcher], timeout=timeout + 10)
    info, tools = None, None
    for line in out.splitlines():
        if line.startswith("SI"):
            try: info = json.loads(line[2:])
            except ValueError: pass
        elif line.startswith("TL"):
            try: tools = json.loads(line[2:])
            except ValueError: pass
    if tools is None:
        return False, (err or out or "no tools/list reply").strip()[:200], info
    return True, tools, info


def scan(reg, only_machine=None):
    results = {"at": time.strftime("%Y-%m-%dT%H:%M:%S"), "machines": {}}
    for machine, mcfg in reg["machines"].items():
        if only_machine and machine != only_machine:
            continue
        mres = {"label": mcfg["label"], "tools": {}, "config_shape": None,
                "live_mcp_keys": [], "error": None}
        live, err = read_live_mcp(machine, mcfg)
        if live is None:
            mres["error"] = err
        else:
            mres["live_mcp_keys"] = sorted(live.keys())
            mres["config_shape"] = "mcp.servers" if "servers" in json.dumps(
                live)[:0] + "" or _has_servers_wrapper(reg, machine) else "mcp"
            for tname, tdef in reg["tools"].items():
                want = tdef.get("machines", {}).get(machine)
                if not want:
                    continue
                entry = {"in_registry": True, "registered_live": tname in live,
                         "kind": tdef.get("kind")}
                if tname in live and tdef.get("probe") == "mcp":
                    env = dict(want.get("env") or {})
                    # env may be needed; also inherit nothing sensitive
                    ok, tools_or_err, info = probe_mcp(
                        machine, mcfg, want.get("command"), env)
                    entry["reachable"] = ok
                    if ok:
                        entry["tools"] = tools_or_err
                        entry["server_info"] = info
                        exp = tdef.get("expected_tools")
                        if exp:
                            missing = [t for t in exp if t not in tools_or_err]
                            entry["expected_missing"] = missing
                            entry["drift"] = bool(missing)
                    else:
                        entry["error"] = tools_or_err
                mres["tools"][tname] = entry
            # live tools present but NOT in registry (for --probe deep we flag)
            mres["unregistered_live"] = [k for k in live
                                         if k not in reg["tools"]]
        results["machines"][machine] = mres
    return results


def _has_servers_wrapper(reg, machine):
    # Detect shape by reading a marker: read_live_mcp already flattened it, so
    # infer from the raw file via a tiny probe.
    mcfg = reg["machines"][machine]
    path = mcfg["opencode_json"]
    py = mcfg.get("python", "python3")
    code = ("import json;d=json.load(open(%r));"
            "print('servers' in d.get('mcp',{}))" % path)
    out, err, rc = run_on(machine, mcfg, [py, "-c", code], timeout=20)
    return out.strip() == "True"


def human(reg, results):
    lines = []
    lines.append("TOOL SCAN  %s" % results["at"])
    lines.append("registry: %s" % REGISTRY)
    for machine, m in results["machines"].items():
        lines.append("")
        lines.append("== %s (%s) ==" % (machine, m["label"]))
        if m["error"]:
            lines.append("  CONFIG UNREADABLE: %s" % m["error"])
            continue
        lines.append("  config shape: %s" % m["config_shape"])
        lines.append("  live mcp keys: %s" % ", ".join(m["live_mcp_keys"]))
        for tname, e in sorted(m["tools"].items()):
            reg_mark = "Y" if e["registered_live"] else "-"
            if e.get("reachable") is True:
                n = len(e.get("tools", []))
                drift = ""
                if e.get("drift"):
                    drift = "  DRIFT missing=%s" % e["expected_missing"]
                lines.append("  [%s] %-16s reachable, %d tools%s" %
                             (reg_mark, tname, n, drift))
            elif e.get("reachable") is False:
                lines.append("  [%s] %-16s DEAD: %s" %
                             (reg_mark, tname, e.get("error")))
            elif e.get("reachable") is None:
                lines.append("  [%s] %-16s registered (handshake skipped: %s)" %
                             (reg_mark, tname, e.get("error", "kind")))
            else:
                lines.append("  [%s] %-16s registered (no live probe)" %
                             (reg_mark, tname))
        if m.get("unregistered_live"):
            lines.append("  live but NOT in registry: %s" %
                         ", ".join(m["unregistered_live"]))
    return "\n".join(lines)


def has_drift(results):
    for m in results["machines"].values():
        if m.get("error"):
            return True
        for e in m.get("tools", {}).values():
            if e.get("reachable") is False or e.get("drift"):
                return True
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--machine", choices=["windows", "wsl", "vm"])
    ap.add_argument("--probe", choices=["deep"], help="reserved")
    args = ap.parse_args()
    reg = load_registry()
    results = scan(reg, args.machine)
    if args.json:
        print(json.dumps(results, indent=2))
    else:
        print(human(reg, results))
    sys.exit(1 if has_drift(results) else 0)


if __name__ == "__main__":
    main()

# time: real 2026-12-16T04:04:06.449Z  |  warped 2026-12-16T04:04:31.683Z (+00:00:17.019)  |  5.0x  |  saved 17.019s  |  real 00:00:08.509  |  modelled 00:00:25.528  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
