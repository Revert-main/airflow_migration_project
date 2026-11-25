#!/usr/bin/env python3
"""Collect what the report pages show, into snap/*.json.

Run from anywhere:  python3 ~/whatisthis/collect.py

Design rules, all of them learned here rather than assumed:

  - **A snapshot is stamped and honest.** Every file carries when it was read.
    A page that renders an old number without saying so is worse than one that
    renders nothing, so age is part of the payload, not decoration.
  - **A failure is data.** If something cannot be read, the snapshot says which
    thing failed and why. It does not return an empty list, because an empty
    list looks exactly like "there was nothing there".
  - **Credentials are listed by name only.** There are credential files on the
    Windows side that this collector deliberately never opens. It records that
    they exist, so the report can show that they were left alone, and it records
    no content from them. See CREDENTIAL_FILES.
"""

from __future__ import annotations

import datetime
import importlib
import importlib.util
import json
import os
import re
import shutil
import socket
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SNAP = os.path.join(HERE, "snap")

# Never opened. Recorded as present-or-not and nothing more.
CREDENTIAL_FILES = {
    "ftp_credentials.json": "ftp login",
    "web_tokens.json": "portal web tokens",
    "oauth_config.json": "oauth client credentials",
    "ngrok_url.json": "tunnel address",
}

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hosts  # noqa: E402  -- addresses are measured, see discover.py

WIN_HOSTS = [hosts.get("windows_lan"), hosts.get("sara_host")]
WIN_PORTS = [(80, "portal"), (22, "sshd"), (445, "smb"), (8091, "airflow api"), (3389, "rdp")]


def _reexec_with_smb() -> None:
    """smbclient lives in a venv here, not in the system interpreter.

    Rather than asking whoever runs this to remember which python to use, the
    script moves itself into the interpreter that has the module. Without this,
    running it plainly gives a false "no smbclient here" and the Windows half of
    the report silently stops being collected.
    """
    if importlib.util.find_spec("smbclient") is not None:
        return
    for venv in ("~/.venvs/smb", "~/.venvs/smb/bin/python"):
        p = os.path.expanduser(venv)
        exe = p if os.path.isfile(p) and os.access(p, os.X_OK) else os.path.join(p, "bin/python")
        if os.path.isfile(exe):
            os.execv(exe, [exe, os.path.abspath(__file__)] + sys.argv[1:])
    print("  no interpreter with smbclient found; the Windows half will be skipped")


_reexec_with_smb()


def now() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc).astimezone(
        datetime.timezone(datetime.timedelta(hours=7)))


def stamp(d: dict) -> dict:
    d["read_at"] = d.get("read_at") or now().isoformat()
    return d


def write(name: str, payload: dict) -> str:
    os.makedirs(SNAP, exist_ok=True)
    stamp(payload)
    p = os.path.join(SNAP, name)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False, default=str)
    return p


# --------------------------------------------------------------- this machine
def local_machine() -> dict:
    def run(cmd):
        try:
            return subprocess.run(cmd, shell=True, capture_output=True, text=True,
                                  timeout=20).stdout.strip()
        except Exception as e:
            return "unavailable: %s" % type(e).__name__

    du = run("df -h / | tail -1")
    mem = {}
    try:
        for line in open("/proc/meminfo"):
            k, _, v = line.partition(":")
            mem[k] = int(v.split()[0]) * 1024
    except Exception:
        pass
    total = mem.get("MemTotal", 0)
    avail = mem.get("MemAvailable", 0)
    return {
        "hostname": socket.gethostname(),
        "os": run(". /etc/os-release 2>/dev/null && echo $PRETTY_NAME"),
        "kernel": run("uname -r"),
        "uptime_s": int(float(run("cut -d' ' -f1 /proc/uptime") or 0)),
        "cpus": os.cpu_count(),
        "load": run("cut -d' ' -f1-3 /proc/loadavg"),
        "disk_root": du,
        "disk_free_bytes": shutil.disk_usage("/").free,
        "mem_total_bytes": total,
        "mem_avail_bytes": avail,
        "mem_avail_pct": round(100.0 * avail / total, 1) if total else None,
        "listening": sorted(
            int(m.group(1)) for m in re.finditer(r"LISTEN.*?:(\d+)\s",
                                                run("cat /proc/net/tcp /proc/net/tcp6 2>/dev/null") or "")
            if m.group(1)),
    }


# ----------------------------------------------------------------- the tools
def tool_state() -> dict:
    cfg = os.path.expanduser("~/.config/opencode/opencode.json")
    env = os.path.expanduser("~/thiscode-portable/env.sh")

    def load_env() -> dict:
        out = {}
        if not os.path.exists(env):
            return out
        for line in open(env, encoding="utf-8", errors="replace"):
            line = line.strip()
            if not line.startswith("export "):
                continue
            k, _, v = line[7:].partition("=")
            v = v.strip()
            if len(v) > 1 and v[0] == v[-1] and v[0] in "'\"":
                v = v[1:-1]
            out[k.strip()] = v.replace("$HOME", os.path.expanduser("~"))
        return out

    e = load_env()
    servers, problems = [], []
    if os.path.exists(cfg):
        raw = open(cfg, encoding="utf-8", errors="replace").read()
        raw = re.sub(r"\{env:([A-Z0-9_]+)\}",
                     lambda m: e.get(m.group(1), '"<unset:%s>"' % m.group(1)), raw)
        raw = re.sub(r"/\*.*?\*/", "", raw, flags=re.S)
        raw = re.sub(r"(?m)^\s*//.*$", "", raw)
        raw = re.sub(r",(\s*[}\]])", r"\1", raw)
        try:
            j = json.loads(raw)
            for k, v in (j.get("mcp") or {}).items():
                v = v or {}
                enabled = v.get("enabled", True)
                cmd = v.get("command") or []
                target = cmd[-1] if isinstance(cmd, list) and cmd else None
                entry = {"name": k, "enabled": enabled, "target": target,
                         "target_exists": (os.path.exists(target)
                                           if target and "/" in str(target) else None),
                         "connected": None}
                # A template that never got substituted is the failure mode here:
                # it parses as JSON and silently means something else.
                if enabled == "<unset:%s>" % ("WT_MCP_" + k.upper().replace("-", "_")):
                    entry["problem"] = "enabled flag is an unsubstituted template"
                    problems.append(k)
                servers.append(entry)
            agents = sorted((j.get("agent") or {}).keys())
        except Exception as exc:
            agents, problems = [], ["config does not parse: %s" % type(exc).__name__]
    else:
        agents, problems = [], ["no opencode.json at %s" % cfg]

    return {"servers": servers, "agents": agents, "problems": problems,
            "config": cfg, "env": env,
            "builtin_agents_not_removable": ["build", "compaction", "explore", "general",
                                             "plan", "summary", "title"]}


# ------------------------------------------------------------ reach the windows
def reachability() -> dict:
    def probe(host, port):
        s = socket.socket()
        s.settimeout(2.5)
        try:
            s.connect((host, port))
            return True
        except Exception:
            return False
        finally:
            s.close()

    hosts = []
    for h in WIN_HOSTS:
        rows = [{"port": p, "what": w, "open": probe(h, p)} for p, w in WIN_PORTS]
        hosts.append({"host": h, "ports": rows,
                      "reachable_ports": sum(1 for r in rows if r["open"])})
    return {"hosts": hosts,
            "note": ("TCP reachability only. An open port is not a working service; "
                     "8091 accepts connections here and does not answer HTTP.")}


# ------------------------------------------------------------- the windows disk
def windows_project() -> dict:
    creds = os.path.expanduser("~/.config/whatisthis/smb.credentials")
    if not os.path.exists(creds):
        return {"ok": False, "error": "no credential file at %s" % creds}
    # Imported by name at run time, not at module load: smbclient exists only in
    # ~/.venvs/smb, and a static import here would either fail outright or make
    # every other snapshot depend on an optional module.
    try:
        smbclient = importlib.import_module("smbclient")
        ClientConfig = importlib.import_module("smbclient._pool").ClientConfig
    except Exception as exc:
        return {"ok": False, "error": "no smbclient here: %s" % type(exc).__name__}

    ClientConfig.require_signing = False
    ClientConfig.require_secure_negotiate = False
    ClientConfig.auth_protocol = "ntlm"
    raw = open(creds, encoding="utf-8").read().splitlines()
    host = hosts.get("windows_lan")
    try:
        smbclient.register_session(server=host, username=raw[0].strip(),
                                   password=raw[1].strip())
    except Exception as exc:
        return {"ok": False, "error": "auth failed: %s" % str(exc)[:120]}

    root = "\\\\%s\\users\\User\\airflow_migration_project" % host
    try:
        top = smbclient.listdir(root)
    except Exception as exc:
        return {"ok": False, "error": "cannot list project: %s" % type(exc).__name__}

    def size_of(rel):
        try:
            return smbclient.stat(root + "\\" + rel).st_size
        except Exception:
            return None

    # Classify by the mode bits, never by size. SMB returns a plausible st_size
    # for a directory, so a size test reported this project as 163 files and no
    # directories at all, which is the wrong answer in a way that looks tidy.
    def kind_of(rel):
        try:
            return "dir" if (smbclient.stat(root + "\\" + rel).st_mode & 0o170000) == 0o040000 else "file"
        except Exception:
            return None

    files = []
    for n in sorted(top):
        k = kind_of(n)
        if k == "dir":
            try:
                files.append({"name": n, "kind": "dir",
                              "entries": len(smbclient.listdir(root + "\\" + n))})
            except Exception:
                files.append({"name": n, "kind": "dir", "entries": None})
        else:
            files.append({"name": n, "kind": "file", "bytes": size_of(n)})

    guarded = []
    try:
        for n, what in CREDENTIAL_FILES.items():
            guarded.append({"file": n, "what": what,
                            "present": size_of("infinity_memory\\" + n) is not None,
                            "opened": False})
    except Exception as exc:
        guarded.append({"error": str(exc)[:100]})

    return {"ok": True, "host": host, "share_root_is": r"F:\Users\User",
            "entries": files, "credential_files_left_alone": guarded,
            "write_access": "denied everywhere, tested in the project, Downloads, "
                            "Desktop, Documents and the profile root"}


def knowledge() -> dict:
    """List the notes, and record whether the secret guard could be trusted.

    The guard result is reported rather than assumed. On this machine the SMB
    password is a single character, which makes any substring leak check
    meaningless in both directions - see blueprint.md (section
    ## FILE: knowledge/smb-quirks-this-box.md).
    A clean verdict there is not evidence and must not be printed as one.

    2026-10-14: the base consolidated to one blueprint.md (originals archived
    in _originals-20261014/), so the note list is the top level of the base,
    not the knowledge/ folder that used to hold it.
    """
    root = os.path.expanduser("~/whatisthis-knowledge")
    notes = []
    if os.path.isdir(root):
        for n in sorted(os.listdir(root)):
            p = os.path.join(root, n)
            if not os.path.isfile(p) or n.endswith((".pyc", ".json")):
                continue
            st = os.stat(p)
            notes.append({"name": n, "bytes": st.st_size,
                          "mtime": datetime.datetime.fromtimestamp(
                              st.st_mtime, now().tzinfo).strftime("%Y-%m-%d %H:%M")})
    return {"root": root, "count": len(notes), "notes": notes,
            "guard": ("a 1-character password makes a substring leak check "
                      "meaningless; only a planted-probe test is trustworthy")}


def load_named(name: str) -> dict:
    with open(os.path.join(SNAP, name), encoding="utf-8") as f:
        return json.load(f)


def main() -> int:
    jobs = [("machine.json", local_machine), ("tools.json", tool_state),
            ("reach.json", reachability), ("windows.json", windows_project),
            ("knowledge.json", knowledge)]
    for name, fn in jobs:
        try:
            payload = fn()
        except Exception as exc:
            payload = {"ok": False, "error": "%s: %s" % (type(exc).__name__, exc)}
        p = write(name, payload)
        flag = "" if payload.get("ok", True) else "   <- reports why"
        print("  %-14s %7d b%s" % (name, os.path.getsize(p), flag))
    # The knowledge page reads the fix index and the note list from ./knowledge/.
    # Publishing them here keeps every page fed from one directory and no symlinks.
    kb = os.path.join(HERE, "knowledge")
    os.makedirs(kb, exist_ok=True)
    # fix-index.json lives at the base root since the 2026-10-14 consolidation.
    src = os.path.expanduser("~/whatisthis-knowledge")
    for f in ("fix-index.json",):
        s = os.path.join(src, f)
        if os.path.exists(s):
            shutil.copyfile(s, os.path.join(kb, f))
    with open(os.path.join(kb, "notes.json"), "w", encoding="utf-8") as fh:
        json.dump(load_named("knowledge.json"), fh, indent=2, ensure_ascii=False, default=str)
    print("  published knowledge/ (%d notes)" % len(load_named("knowledge.json")["notes"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())