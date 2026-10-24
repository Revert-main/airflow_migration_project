"""Run a command in the WSL distro, and survive a wedged WSL service.

    python wsl_run.py "systemctl --user is-active airflow-dag-processor"
    python wsl_run.py --cleanup-only

Why this exists
---------------
`wsl -d Ubuntu-26.04 -e bash -lc "..."` is the only way to reach the other
operating system on this machine, and it fails in a way that makes itself
worse. When the service cannot start a session, the client reports
`Wsl/Service/WSAETIMEDOUT` after 30 s -- and then *stays alive*, together with
the `wslhost.exe` it spawned. Those two leftovers are what wedge the service
for everybody else: measured 2026-10-22, eight stuck clients (from 18:30 and
22:28) made seven of eight fresh calls fail, each one adding another client.
Kill the leftovers and the next call answers in 0.2 s.

The order below is the whole fix:

1. before a call, kill the clients that are already stuck;
2. make the call;
3. if it failed with the service timeout, kill the client it just left behind
   and try again.

A call that never exits is not the same as a call that is slow. A slow one has
a live `wslhost.exe` and a parent shell that is still there; a stuck one is
older than the cutoff and its shell is gone. The cutoff is deliberately short
(3 minutes) because a real command that takes longer than that is unusual, and
a stale client blocks every later call.

One client is deliberately NOT killed: the VS Code WSL server
(`VSCODE_WSL_EXT_LOCATION`, `vscode-server`). It belongs to the editor, and
killing it would break the user's terminal. It is also a real cause of the
wedge, measured 2026-10-22: with VS Code's WSL server up, every new session
timed out, and killing it (and its wslhost children) made the channel answer
again in 5 s. So when the channel is wedged and only VS Code's clients are
left, the fix is to close the WSL terminal in VS Code -- or to kill those
clients by hand. This script will not do it for you.
"""
import argparse
import os
import subprocess
import sys
import time

DISTRO = os.environ.get("WT_WSL_DISTRO", "Ubuntu-26.04")
STALE_SECONDS = int(os.environ.get("WT_WSL_STALE_SECONDS", "180"))
RETRIES = int(os.environ.get("WT_WSL_RETRIES", "3"))
TIMEOUT = int(os.environ.get("WT_WSL_TIMEOUT", "60"))

PS = (
    "$cut = (Get-Date).AddSeconds(-{cut}); "
    "$ids = Get-CimInstance Win32_Process -Filter \"Name='wsl.exe'\" | "
    "Where-Object {{ $_.CreationDate -lt $cut -and $_.CommandLine -notlike '*VSCODE_WSL_EXT*' -and $_.CommandLine -notlike '*vscode-server*' }} | "
    "Select-Object -ExpandProperty ProcessId; "
    "$ids -join ' '"
)


def _stale_clients():
    """PIDs of wsl.exe processes that have been alive longer than the cutoff."""
    try:
        r = subprocess.run(
            ["powershell", "-NoProfile", "-Command", PS.format(cut=STALE_SECONDS)],
            capture_output=True, text=True, timeout=20)
        out = (r.stdout or "").strip()
        return [int(x) for x in out.split() if x.isdigit()]
    except Exception:
        return []


def _kill(pids):
    """Kill the given PIDs, and the wslhost.exe children that hang off them."""
    for pid in pids:
        try:
            kids = subprocess.run(
                ["powershell", "-NoProfile", "-Command",
                 "(Get-CimInstance Win32_Process -Filter "
                 "\"ParentProcessId={0} and Name='wslhost.exe'\" | "
                 "Select-Object -ExpandProperty ProcessId) -join ' '".format(pid)],
                capture_output=True, text=True, timeout=15).stdout.split()
        except Exception:
            kids = []
        for kid in kids:
            _taskkill(kid)
        _taskkill(pid)


def _taskkill(pid):
    try:
        subprocess.run(["taskkill", "/PID", str(pid), "/F"],
                       capture_output=True, text=True, timeout=20)
    except Exception:
        pass


def clean_stale(verbose=False):
    pids = _stale_clients()
    if pids:
        _kill(pids)
        if verbose:
            print("wsl_run: killed %d stuck client(s): %s"
                  % (len(pids), ", ".join(str(p) for p in pids)), file=sys.stderr)
    return pids


def run(script, timeout=TIMEOUT, retries=RETRIES, verbose=False):
    """Run a bash command in the distro. Returns (exit_code, stdout, stderr)."""
    cmd = ["wsl", "-d", DISTRO, "-e", "bash", "-lc", script]
    last = (-1, "", "")
    for attempt in range(1, retries + 1):
        clean_stale(verbose)
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
            out = (r.stdout or "").strip()
            err = (r.stderr or "").strip()
            if r.returncode == 0 or "WSAETIMEDOUT" not in err:
                return (r.returncode, out, err)
            last = (r.returncode, out, err)
        except subprocess.TimeoutExpired:
            last = (-2, "", "timeout after %ss" % timeout)
        except Exception as exc:
            last = (-3, "", str(exc))
        if verbose:
            print("wsl_run: attempt %d failed (%s), retrying"
                  % (attempt, last[2][:80]), file=sys.stderr)
        # The client that just failed is itself part of the problem.
        clean_stale(verbose)
        time.sleep(1)
    return last


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("command", nargs="*", help="bash command to run in the distro")
    ap.add_argument("--cleanup-only", action="store_true")
    ap.add_argument("--timeout", type=int, default=TIMEOUT)
    ap.add_argument("--retries", type=int, default=RETRIES)
    ap.add_argument("--verbose", action="store_true")
    args = ap.parse_args()

    if args.cleanup_only:
        pids = clean_stale(verbose=True)
        print("stuck clients killed: %d" % len(pids))
        return 0

    if not args.command:
        ap.error("no command given")

    code, out, err = run(" ".join(args.command), timeout=args.timeout,
                         retries=args.retries, verbose=args.verbose)
    if out:
        print(out)
    if err:
        print(err, file=sys.stderr)
    return code


if __name__ == "__main__":
    sys.exit(main())
