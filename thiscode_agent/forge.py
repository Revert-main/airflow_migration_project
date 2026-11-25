#!/usr/bin/env python3
"""
FORGE — a self-verifying code-writing bot
=========================================

Design by WhatisThis. This is not a chatbot that pastes code and wishes you
luck. FORGE writes a program, RUNS it, reads the real exit code and stderr, and
feeds the failure back to the model until the program actually works. The
difference between "a bot that writes code" and "a bot that writes programs
that run" is this loop, and the loop is the whole point.

Architecture (mine, not a wrapper around anyone's agent):

    ┌─────────┐   prompt    ┌──────────────────┐
    │  chat /  │ ──────────► │  online LLM brain │  text in -> text out
    │   CLI    │             │  (opencode gateway)│  the language part only
    └─────────┘             └────────┬─────────┘
                                     │ code block
                              ┌──────▼──────┐
                              │   my engine  │  write file -> run -> capture
                              │  verify loop │  exit code + stderr -> re-prompt
                              └──────┬──────┘
                                     │ on failure: real error back to brain
                                     ▼
                              program that exits 0

The LLM is only the language brain (I cannot invent a new neural model -- that
would be a lie). Everything that makes the output WORKING is my engine: the
file writing, the real execution, the stderr capture, the repair iteration. You
talk to it in plain language, it hands you a program that runs.

Engine guarantees:
  - code is extracted from a fenced block, never eval'd as text
  - runs in a real subprocess, real exit code, real stderr
  - up to `max_iters` repair rounds, each fed the ACTUAL failure
  - reports honestly: WORKING (exit 0) vs GAVE UP (with the last error)

CLI:
    python forge.py "write a python script that prints the first 20 primes"
    python forge.py --interactive
    python forge.py --chat "build me a url health checker"
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Dict, List, Optional, Tuple

# --- config -------------------------------------------------------------------
# The online LLM brain. Reached through the opencode gateway's own CLI, which
# handles auth + discovery. This is the only "internet" dependency; everything
# else (write/run/verify) is local and real.
# Measured 2026-10-14: a bare "opencode" here is not enough. The server is
# started from a portal job whose PATH does not carry the npm shim directory,
# so subprocess.run(["opencode", ...]) died with
# FileNotFoundError [WinError 2] and the HTTP handler never answered -- the
# client saw a dropped connection, not a build failure. Resolve a real path,
# and keep the env var as the override.
def _opencode_cmd() -> str:
    env = os.environ.get("FORGE_OPENCODE")
    if env:
        return env
    home = os.environ.get("USERPROFILE") or os.environ.get("HOME") or ""
    appdata = os.environ.get("APPDATA") or ""
    candidates = [
        os.path.join(appdata, "npm", "opencode.cmd") if appdata else "",
        os.path.join(home, ".opencode", "bin", "opencode.exe") if home else "",
        os.path.join(home, ".opencode", "bin", "opencode") if home else "",
        "opencode",
    ]
    for c in candidates:
        if c and (os.path.isfile(c) or c == "opencode"):
            return c
    return "opencode"


OPENCODE_CMD = _opencode_cmd()
BRAIN_MODEL = os.environ.get("FORGE_MODEL", "opencode/longcat-2.5-preview-free")
PYTHON = sys.executable or "python"


class Brain:
    """The online LLM. Text in, text out.

    Reached through `opencode run`, the CLI's one-shot mode. This is the only
    path on this box that reaches a real online model synchronously -- the raw
    session/prompt API generates tokens but never returns the assistant text,
    and direct provider keys (anthropic/google/zen) are all rejected from
    scripts. `opencode run` IS the opencode runtime, so the free-tier gate that
    blocks raw API calls does not apply to it.
    """

    def __init__(self, model: str = BRAIN_MODEL):
        self.model = model

    def complete(self, prompt: str, timeout_s: int = 180) -> str:
        """Send a prompt, wait, return the assistant's reply text (sync)."""
        cmd = [OPENCODE_CMD, "run", "--model", self.model, prompt]
        try:
            r = subprocess.run(cmd, capture_output=True, text=True,
                               encoding="utf-8", errors="replace",
                               timeout=timeout_s)
        except subprocess.TimeoutExpired:
            return ""
        out = (r.stdout or "")
        # strip the "> build · model" header line opencode run prepends
        lines = out.splitlines()
        if lines and lines[0].startswith("> "):
            lines = lines[1:]
        return "\n".join(lines).strip()


# --- code extraction ----------------------------------------------------------
_FENCE = re.compile(r"```(?:python|py)?\s*\n(.*?)```", re.S | re.I)


def extract_code(reply: str) -> Optional[str]:
    """Pull the largest python fenced block. Never eval text -- only return it."""
    blocks = _FENCE.findall(reply)
    if not blocks:
        # maybe the whole reply is code with no fence
        if re.search(r"^\s*(import|def|class|from|#!)", reply, re.M):
            return reply.strip()
        return None
    return max(blocks, key=len).strip()


# --- execution + verify engine (the part that makes it work) -------------------
def run_program(code: str, workdir: Path, args: List[str] | None = None,
                timeout_s: int = 60) -> Tuple[int, str, str]:
    """Write code to a real file, run it, return (exit, stdout, stderr)."""
    src = workdir / "program.py"
    src.write_text(code, encoding="utf-8")
    try:
        r = subprocess.run([PYTHON, str(src), *(args or [])],
                           capture_output=True, text=True, encoding="utf-8",
                           errors="replace", cwd=str(workdir), timeout=timeout_s)
        return r.returncode, (r.stdout or ""), (r.stderr or "")
    except subprocess.TimeoutExpired:
        return 124, "", f"TIMEOUT after {timeout_s}s"
    except Exception as e:
        return 1, "", f"LAUNCH ERROR: {e}"


REPAIR_PROMPT = """The program you wrote FAILED when I ran it. Here is the REAL output.

Exit code: {exit}
--- stderr ---
{err}
--- stdout ---
{out}

Fix it. Return ONE complete python program in a single ```python fenced block,
and nothing else. The fixed program must run with exit code 0 and print
something useful. Do not explain, just return the corrected code."""

# Rewritten 2026-10-14 after three measured NO_CODE runs. The old prompt put the
# persona first and explicitly allowed "one short line of explanation" after the
# block, which the free model took as an invitation to chat: it replied in Thai,
# asked the owner what to build, and never emitted a fence. A direct
# `opencode run --model opencode/longcat-2.5-preview-free` with a terse,
# format-first instruction DID return a fenced block in 5.3 s, so the ability
# was there and the contract was wrong. Now the instruction is first, the
# output shape is stated twice, and prose is forbidden rather than permitted.
INITIAL_PROMPT = """Write one Python program. Output format is strict.

TASK: {req}

OUTPUT RULES (these are the only rules):
1. Reply with ONE ```python fenced block and NOTHING outside it.
2. No greeting, no explanation, no questions, no summary.
3. The program must run standalone with `python program.py` and exit 0.
4. No placeholders, no TODOs, no pseudocode.

Begin the reply with the fence on the first line:"""



class Forge:
    def __init__(self, brain: Brain, max_iters: int = 4, timeout_s: int = 60):
        self.brain = brain
        self.max_iters = max_iters
        self.timeout_s = timeout_s

    def build(self, request: str, workdir: Optional[Path] = None,
              run_args: List[str] | None = None, log=print) -> Dict:
        workdir = workdir or Path(tempfile.mkdtemp(prefix="forge_"))
        workdir.mkdir(parents=True, exist_ok=True)

        log(f"[forge] brain: {self.brain.model}")
        log(f"[forge] request: {request[:80]}")
        reply = self.brain.complete(INITIAL_PROMPT.format(req=request))
        code = extract_code(reply)
        if not code:
            return {"status": "NO_CODE", "reply": reply, "workdir": str(workdir)}

        for attempt in range(1, self.max_iters + 1):
            log(f"[forge] attempt {attempt}: writing + running ...")
            exitc, out, err = run_program(code, workdir, run_args, self.timeout_s)
            if exitc == 0:
                log(f"[forge] ✅ WORKING (exit 0) after {attempt} attempt(s)")
                return {"status": "WORKING", "attempts": attempt, "exit": 0,
                        "stdout": out, "path": str(workdir / "program.py"),
                        "code": code}
            log(f"[forge] ✗ exit {exitc}: {err.strip().splitlines()[-1] if err.strip() else '(no stderr)'}")
            reply = self.brain.complete(REPAIR_PROMPT.format(
                exit=exitc, err=err[-2000:], out=out[-1000:]))
            fixed = extract_code(reply)
            if not fixed:
                log("[forge] brain returned no code; stopping")
                break
            code = fixed

        return {"status": "GAVE_UP", "attempts": self.max_iters, "exit": exitc,
                "stderr": err[-2000:], "stdout": out[-1000:], "code": code,
                "path": str(workdir / "program.py")}


# --- chat loop ----------------------------------------------------------------
SYSTEM_STYLE = """You are FORGE. When the user asks for a program, write it and
verify it. Keep replies short. Put the program in one ```python block."""

def chat(brain: Brain, forge: Forge) -> None:
    print("FORGE chat — describe a program. Type 'quit' to exit.")
    print(f"model: {brain.model}\n")
    while True:
        try:
            req = input("you> ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            break
        if req.lower() in {"quit", "exit", "q"}:
            break
        if not req:
            continue
        res = forge.build(req, log=lambda s: print("  " + s))
        if res["status"] == "WORKING":
            print(f"\nforge> ✅ working program at {res['path']} "
                  f"(attempts: {res['attempts']})")
            print("----- output -----")
            print(res.get("stdout", "").strip()[:2000])
            print("------------------")
        else:
            print(f"\nforge> ⚠ {res['status']} — last error:")
            print((res.get("stderr", res.get("reply", "")) or "").strip()[:1500])
        print()


def main(argv: List[str]) -> int:
    ap = argparse.ArgumentParser(prog="forge")
    ap.add_argument("request", nargs="*")
    ap.add_argument("--interactive", "--chat", action="store_true", dest="chat")
    ap.add_argument("--model", default=BRAIN_MODEL)
    ap.add_argument("--iters", type=int, default=4)
    ap.add_argument("--timeout", type=int, default=60)
    ap.add_argument("--outdir", default=None)
    a = ap.parse_args(argv[1:])

    brain = Brain(model=a.model)
    forge = Forge(brain, max_iters=a.iters, timeout_s=a.timeout)

    if a.chat or not a.request:
        chat(brain, forge)
        return 0

    req = " ".join(a.request)
    outdir = Path(a.outdir) if a.outdir else None
    res = forge.build(req, workdir=outdir)
    print(json.dumps({k: v for k, v in res.items() if k != "code"},
                     ensure_ascii=False, indent=2))
    return 0 if res["status"] == "WORKING" else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
