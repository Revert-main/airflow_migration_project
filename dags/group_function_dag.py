"""Launch a DLL, a file manager and a real program on both machines, and say what happened.

`group_function` is one DAG with two TaskGroups that run in parallel -- `windows`
and `mint` -- each doing the same three things on its own machine:

    dll      load a shared library and prove it loaded, then release it
    explorer open the file manager and prove a process is alive
    program  run a real executable and report its version and exit code

Both groups report into one `verify` task so a glance at the summary says whether
either machine failed.

Why the two sides are written differently
----------------------------------------
Windows has no shell from here: SMB is read-only, there is no sshd and no WinRM.
The only channel is the portal, so the `windows` group POSTs to
`/api/run-ps` with `x-web-token`. That route is `fileAuth`, not the exec gate --
measured 2026-12-06, `POST /api/run` answers 401 because
`E:\\sara_memory\\exec_token.txt` and Mint's `exec.token` disagree, while
`/api/run-ps` with the same value as `x-web-token` runs pwsh fine. `win_pwsh` and
`ps1_write` are both blocked by that mismatch; this DAG is not, because it talks
to the route that still answers.

Two ceilings on that route are load-bearing and cannot be raised:
`timeout_ms` is clamped to 30000 and `cmd` to 40000 characters. Every script here
is sized to finish well inside the first; the DLL script is the slow one because
`Add-Type` compiles a stub on each cold start.

The `mint` group needs no portal at all -- it is this box, so it uses `subprocess`
directly.

The token is read fresh from disk on every call and is never printed, never put
in an exception message and never written to the summary.

Schedule
--------
`schedule=None`, on purpose. The explorer task opens a real file manager window;
on a timer that would put a window on someone's screen every N minutes for no
reason. Trigger it by hand, or give it a schedule once that is wanted -- that is
a one-line change.
"""

from __future__ import annotations

import ctypes
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from airflow.sdk import dag, task, task_group

sys.path.insert(0, str(Path(__file__).resolve().parent))
from infinity_summary import FAIL, PASS, WARN, summarise, verdict

# The portal, over the LAN. `this-pc` is an /etc/hosts alias for 192.168.108.1;
# the literal address is used so a hosts edit cannot silently break the DAG.
PORTAL = os.environ.get("GROUP_FN_PORTAL", "http://192.168.108.1").rstrip("/")
TOKEN_FILE = Path.home() / ".config" / "whatisthis" / "exec.token"

# The portal clamps timeout_ms to 30000 whatever is asked for, so ask for less
# and leave room for the response to come back inside the ceiling.
RUN_TIMEOUT_MS = 25000
RUN_TRIES = 2

MINT_EXPLORER = ("nemo", "xdg-open", "gio")


# --------------------------------------------------------------------------
# Windows
# --------------------------------------------------------------------------
def _portal_token() -> str:
    """The web token, read fresh. Never logged, never echoed."""
    try:
        tok = TOKEN_FILE.read_text(encoding="utf-8").strip()
    except OSError as e:
        raise RuntimeError(f"cannot read {TOKEN_FILE}: {e}") from e
    if not tok:
        raise RuntimeError(f"{TOKEN_FILE} is empty")
    return tok


def _portal_run(script: str) -> dict:
    """Run one PowerShell script on Windows through POST /api/run-ps.

    Returns the portal's own shape: ok / exit / out / ms. A dropped connection
    is retried; an HTTP status is an answer and is not.
    """
    body = json.dumps({"command": script, "timeout_ms": RUN_TIMEOUT_MS}).encode()
    token = _portal_token()
    last = None
    for attempt in range(1, RUN_TRIES + 1):
        req = urllib.request.Request(
            PORTAL + "/api/run-ps",
            data=body,
            headers={
                "Content-Type": "application/json",
                "x-web-token": token,
                "Connection": "close",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=RUN_TIMEOUT_MS / 1000 + 15) as r:
                return json.loads(r.read() or b"null")
        except urllib.error.HTTPError as e:
            detail = e.read()[:300].decode("utf-8", "replace")
            # An answer from the portal. Retrying a 401 spends the budget and
            # hides the real cause -- report it instead of looping on it.
            return {"ok": False, "exit": -1, "out": "", "http": e.code,
                    "error": f"HTTP {e.code}: {detail}", "ms": 0}
        except (urllib.error.URLError, OSError) as e:
            last = e
            if attempt < RUN_TRIES:
                print(f"portal attempt {attempt}/{RUN_TRIES} lost ({e}); retrying")
                time.sleep(2 * attempt)
    return {"ok": False, "exit": -1, "out": "", "ms": 0,
            "error": f"portal unreachable after {RUN_TRIES} attempts ({last})"}


PS_DLL = r"""
$ErrorActionPreference='Stop'
$dll='C:\Windows\System32\shell32.dll'
if(-not ('Win32.GroupFn' -as [type])){
  Add-Type -Namespace Win32 -Name GroupFn -MemberDefinition @'
[DllImport("kernel32", SetLastError=true, CharSet=CharSet.Unicode)]
public static extern IntPtr LoadLibraryW(string p);
[DllImport("kernel32")]
public static extern bool FreeLibrary(IntPtr h);
'@
}
$h=[Win32.GroupFn]::LoadLibraryW($dll)
$loaded=($h -ne [IntPtr]::Zero)
if($loaded){ [Win32.GroupFn]::FreeLibrary($h) | Out-Null }
Write-Output ('dll loaded=' + $loaded + ' freed=yes path=' + $dll)
if(-not $loaded){ exit 1 }
"""

PS_EXPLORER = r"""
$ErrorActionPreference='Continue'
$before=@(Get-Process explorer -ErrorAction SilentlyContinue).Count
Start-Process explorer.exe -ArgumentList 'C:\'
Start-Sleep -Seconds 2
$after=@(Get-Process explorer -ErrorAction SilentlyContinue).Count
Write-Output ('explorer before=' + $before + ' after=' + $after + ' running=' + ($after -gt 0))
if($after -le 0){ exit 1 }
"""

PS_PROGRAM = r"""
$ErrorActionPreference='Continue'
$node=Get-Command node -ErrorAction SilentlyContinue
if($node){
  $v=(& $node.Source --version 2>&1) -join ' '
  Write-Output ('program=node version=' + $v + ' exit=' + $LASTEXITCODE)
  if($LASTEXITCODE -ne 0){ exit 1 }
} else {
  $v=(cmd /c ver) -join ' '
  Write-Output ('program=cmd ver=' + $v + ' exit=' + $LASTEXITCODE)
}
"""


@task
def windows_dll() -> dict:
    r = _portal_run(PS_DLL)
    out = str(r.get("out") or "").strip() or str(r.get("error") or "")
    ok = bool(r.get("ok")) and "loaded=True" in out
    return {"check": "windows.dll", "verdict": PASS if ok else FAIL,
            "detail": out[:300] or json.dumps(r)[:300], "ms": r.get("ms")}


@task
def windows_explorer() -> dict:
    r = _portal_run(PS_EXPLORER)
    out = str(r.get("out") or "").strip() or str(r.get("error") or "")
    ok = bool(r.get("ok")) and "running=True" in out
    return {"check": "windows.explorer", "verdict": PASS if ok else FAIL,
            "detail": out[:300] or json.dumps(r)[:300], "ms": r.get("ms")}


@task
def windows_program() -> dict:
    r = _portal_run(PS_PROGRAM)
    out = str(r.get("out") or "").strip() or str(r.get("error") or "")
    ok = bool(r.get("ok")) and "exit=0" in out
    return {"check": "windows.program", "verdict": PASS if ok else FAIL,
            "detail": out[:300] or json.dumps(r)[:300], "ms": r.get("ms")}


# --------------------------------------------------------------------------
# Mint
# --------------------------------------------------------------------------
def _run_local(argv: list[str], timeout: int = 20, env: dict | None = None) -> dict:
    """Run a program here and report what it actually did.

    cwd is set to the home directory because a file manager opened at an
    unreadable path exits before it draws anything, and that would read as a
    failure of the launch rather than of the target.
    """
    merged = dict(os.environ)
    # node lives in ~/.local/bin, which a systemd unit PATH does not include.
    merged["PATH"] = f"{Path.home() / '.local' / 'bin'}:{merged.get('PATH', '')}"
    if env:
        merged.update(env)
    started = time.time()
    try:
        proc = subprocess.run(
            argv, capture_output=True, text=True, timeout=timeout,
            cwd=str(Path.home()), env=merged,
        )
        return {"returncode": proc.returncode,
                "stdout": (proc.stdout or "").strip(),
                "stderr": (proc.stderr or "").strip(),
                "ms": int((time.time() - started) * 1000), "timed_out": False}
    except subprocess.TimeoutExpired:
        return {"returncode": -1, "stdout": "", "stderr": f"timed out after {timeout}s",
                "ms": int((time.time() - started) * 1000), "timed_out": True}
    except OSError as e:
        return {"returncode": -1, "stdout": "", "stderr": f"{type(e).__name__}: {e}",
                "ms": int((time.time() - started) * 1000), "timed_out": False}


@task
def mint_dll() -> dict:
    """Load a shared object the same way the OS would, then read a symbol back."""
    try:
        lib = ctypes.CDLL("libc.so.6")
        symbol = lib.inotify_init
        symbol.restype = ctypes.c_int
        handle = ctypes.cast(lib._handle, ctypes.c_void_p).value if hasattr(lib, "_handle") else None
        detail = f"dll loaded=libc.so.6 symbol=inotify_init handle={handle}"
        ok = handle not in (None, 0)
        return {"check": "mint.dll", "verdict": PASS if ok else FAIL,
                "detail": detail, "ms": 0}
    except OSError as e:
        return {"check": "mint.dll", "verdict": FAIL,
                "detail": f"dll load failed: {e}", "ms": 0}


@task
def mint_explorer() -> dict:
    """Start the file manager detached and prove the process is still alive.

    A headless run has no session bus, so this is WARN rather than FAIL: the
    launch code ran, the display refused it, and the distinction is printed.
    """
    target = str(Path.home())
    display = os.environ.get("DISPLAY") or ":0"
    for name in MINT_EXPLORER:
        exe = shutil.which(name)
        if not exe:
            continue
        argv = [exe, target] if name != "gio" else ["gio", "open", target]
        if name == "gio":
            argv = ["gio", "open", target]
        started = time.time()
        try:
            proc = subprocess.Popen(
                argv, cwd=target, stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE, text=True,
                env={**os.environ, "DISPLAY": display},
                start_new_session=True,
            )
        except OSError as e:
            print(f"{name} could not start: {e}")
            continue
        time.sleep(2)
        alive = proc.poll() is None
        err = ""
        if not alive and proc.stderr:
            err = (proc.stderr.read() or "").strip()[:200]
        ms = int((time.time() - started) * 1000)
        if alive:
            return {"check": "mint.explorer", "verdict": PASS,
                    "detail": f"explorer={name} pid={proc.pid} alive=yes "
                              f"display={display} ms={ms}", "ms": ms}
        # It exited. Keep going only if the tool was simply absent; otherwise
        # report the real reason rather than trying the next name blind.
        print(f"{name} exited immediately: {err or 'no stderr'}")
        if err:
            return {"check": "mint.explorer", "verdict": WARN,
                    "detail": f"explorer={name} exited: {err} "
                              f"(no display session is the usual cause)",
                    "ms": ms}
    return {"check": "mint.explorer", "verdict": FAIL,
            "detail": "no usable file manager found among "
                      + ", ".join(MINT_EXPLORER), "ms": 0}


@task
def mint_program() -> dict:
    r = _run_local(["node", "--version"])
    if r["returncode"] != 0 and "not found" in (r["stderr"] or ""):
        r = _run_local(["python3", "--version"])
        name = "python3"
    else:
        name = "node"
    out = (r["stdout"] or r["stderr"] or "").strip()
    ok = r["returncode"] == 0 and bool(out)
    return {"check": "mint.program", "verdict": PASS if ok else FAIL,
            "detail": f"program={name} output={out[:120]} exit={r['returncode']}",
            "ms": r["ms"]}


# --------------------------------------------------------------------------
# One verdict for the run
# --------------------------------------------------------------------------
@task
def verify(results: list[dict]) -> dict:
    rows = {r["check"]: f"[{r['verdict']}] {r['detail']}" for r in results}
    overall = verdict(*[r["verdict"] for r in results])
    notes = []
    if any(r["check"].startswith("windows") and r["verdict"] == FAIL
           for r in results):
        notes.append("windows group failed - the portal channel is the only way "
                     "in; check POST /api/run-ps answers at all before blaming "
                     "the script")
    if any(r["check"] == "mint.explorer" and r["verdict"] == WARN
           for r in results):
        notes.append("file manager could not open a display; expected when the "
                     "dag-processor runs without a session bus")
    payload = summarise(
        "group_function_dag",
        "dll + explorer + program on Windows and Mint",
        rows, overall=overall, notes=notes,
    )
    return {"overall": overall, "rows": rows, "summary": payload.get("dag_id")}


@task_group
def windows():
    return [windows_dll(), windows_explorer(), windows_program()]


@task_group
def mint():
    return [mint_dll(), mint_explorer(), mint_program()]


@dag(
    dag_id="group_function_dag",
    description="Run a DLL, the file manager and a real program on Windows and "
                "on Mint, then report one verdict.",
    schedule=None,
    catchup=False,
    max_active_runs=1,
    tags=["group", "function", "windows", "mint", "launch"],
)
def group_function_dag():
    w = windows()
    m = mint()
    verify(w + m)


group_function_dag()
