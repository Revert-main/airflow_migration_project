#!/usr/bin/env python3
"""Drive every configured MCP server over stdio and report which one is dead.

Why this exists: "the MCP is broken" is one symptom with four different causes
(timeout, protocol noise, cwd, filesystem) -- see
whatisthis-knowledge/30-knowledge/mcp-lsp-and-limits.md. The only way to tell
them apart is to start each server by hand, send a real `initialize`, then
`tools/list`, and time it. A server that answers is not broken no matter what
the client says; a server that does not answer gives its own stderr here.

    python data\\mcp_probe.py            # every server with enabled != false
    python data\\mcp_probe.py win-exec dag
    python data\\mcp_probe.py --all      # include the disabled dak-* ones

Exit code 0 only when every probed server answered.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
import time

CONFIG = os.path.expandvars(r"F:\Users\User\.config\opencode\opencode.json")
PROTOCOL = "2025-06-18"
STARTUP_TIMEOUT = 25.0  # the local python/node servers answer in well under 5 s


def resolve(value):
    """Expand opencode's {env:NAME} placeholders the way the client does."""
    if not isinstance(value, str):
        return value
    out = value
    while "{env:" in out:
        start = out.index("{env:")
        end = out.index("}", start)
        name = out[start + 5:end]
        out = out[:start] + os.environ.get(name, "") + out[end + 1:]
    return os.path.expandvars(out)


class Server:
    """One server: spawn, request/response over stdio, timed."""

    def __init__(self, name: str, spec: dict) -> None:
        self.name = name
        self.spec = spec
        self.proc: subprocess.Popen | None = None
        self.lines: list[str] = []
        self.lock = threading.Lock()
        self.stderr: list[str] = []

    # -- plumbing ---------------------------------------------------------
    def _reader(self) -> None:
        assert self.proc and self.proc.stdout
        for raw in self.proc.stdout:
            with self.lock:
                self.lines.append(raw.rstrip("\n"))

    def _err_reader(self) -> None:
        assert self.proc and self.proc.stderr
        for raw in self.proc.stderr:
            self.stderr.append(raw.rstrip("\n"))

    def _send(self, obj: dict) -> None:
        assert self.proc and self.proc.stdin
        self.proc.stdin.write(json.dumps(obj) + "\n")
        self.proc.stdin.flush()

    def _wait_for(self, want_id: int, timeout: float) -> dict | None:
        deadline = time.time() + timeout
        seen = 0
        while time.time() < deadline:
            with self.lock:
                while seen < len(self.lines):
                    line = self.lines[seen]
                    seen += 1
                    line = line.strip()
                    if not line.startswith("{"):
                        continue  # a log line, not a frame
                    try:
                        msg = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    if msg.get("id") == want_id:
                        return msg
            time.sleep(0.05)
        return None

    # -- the probe --------------------------------------------------------
    def run(self) -> dict:
        cmd = resolve(self.spec.get("command"))
        raw_args = self.spec.get("args")
        # opencode allows either {command, args:[...]} or a bare argv array;
        # accept both so the probe does not silently skip a differently-shaped entry.
        if isinstance(cmd, (list, tuple)):
            argv = [resolve(c) for c in cmd]
            argv += [resolve(a) for a in (raw_args or [])]
        else:
            if not isinstance(raw_args, (list, tuple)):
                raw_args = [raw_args] if raw_args else []
            argv = [cmd] + [resolve(a) for a in raw_args]
        if not argv or not argv[0]:
            return {"name": self.name, "ok": False, "error": "no command in config"}

        env = os.environ.copy()
        for k, v in (self.spec.get("env") or {}).items():
            env[k] = str(resolve(v))

        started = time.time()
        try:
            self.proc = subprocess.Popen(  # noqa: S603 - config-driven, local only
                argv,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="replace",
                env=env,
                cwd=resolve(self.spec.get("cwd")) or None,
            )
        except OSError as exc:
            return {"name": self.name, "ok": False, "error": f"spawn failed: {exc}"}

        threading.Thread(target=self._reader, daemon=True).start()
        threading.Thread(target=self._err_reader, daemon=True).start()

        result: dict = {"name": self.name}
        try:
            t0 = time.time()
            self._send({
                "jsonrpc": "2.0", "id": 1, "method": "initialize",
                "params": {
                    "protocolVersion": PROTOCOL,
                    "capabilities": {},
                    "clientInfo": {"name": "mcp-probe", "version": "1.0"},
                },
            })
            init = self._wait_for(1, STARTUP_TIMEOUT)
            init_ms = int((time.time() - t0) * 1000)
            if init is None:
                result.update(ok=False, error="no initialize response",
                              init_ms=init_ms, stderr=self.stderr[-4:])
                return result
            if "error" in init:
                result.update(ok=False, error=f"initialize error: {init['error']}",
                              init_ms=init_ms)
                return result

            server_info = (init.get("result") or {}).get("serverInfo") or {}
            result["init_ms"] = init_ms
            result["server"] = server_info.get("name", "?")

            # A notification must be met with silence; several of these servers
            # used to answer it, which the client reports as a protocol fault.
            self._send({"jsonrpc": "2.0", "method": "notifications/initialized"})

            t1 = time.time()
            self._send({"jsonrpc": "2.0", "id": 2, "method": "tools/list",
                        "params": {}})
            tools = self._wait_for(2, STARTUP_TIMEOUT)
            if tools is None:
                result.update(ok=False, error="no tools/list response",
                              tools_ms=int((time.time() - t1) * 1000))
                return result
            if "error" in tools:
                result.update(ok=False, error=f"tools/list error: {tools['error']}")
                return result

            names = [t.get("name") for t in (tools.get("result") or {}).get("tools", [])]
            result.update(ok=True, tools=len(names), tool_names=names,
                          tools_ms=int((time.time() - t1) * 1000))
            return result
        finally:
            self.close()

    def close(self) -> None:
        if not self.proc:
            return
        try:
            if self.proc.stdin:
                self.proc.stdin.close()
            self.proc.wait(timeout=5)
        except Exception:
            self.proc.kill()
            try:
                self.proc.wait(timeout=5)
            except Exception:
                pass


def main() -> int:
    argv = sys.argv[1:]
    include_disabled = "--all" in argv
    wanted = [a for a in argv if not a.startswith("--")]

    with open(CONFIG, encoding="utf-8") as fh:
        cfg = json.load(fh)
    servers = ((cfg.get("mcp") or {}).get("servers")) or {}

    rows = []
    for name, spec in servers.items():
        if wanted and name not in wanted:
            continue
        if spec.get("enabled") is False and not include_disabled and not wanted:
            continue
        print(f"--- {name}", flush=True)
        rows.append(Server(name, spec).run())

    # report
    print("\n" + "=" * 78)
    print(f"{'server':22} {'ok':4} {'init':>7} {'tools':>6}  detail")
    print("-" * 78)
    bad = 0
    for r in rows:
        if r.get("ok"):
            detail = f"{r.get('server')} · {r.get('tools_ms')} ms"
            print(f"{r['name']:22} yes  {r.get('init_ms', 0):5} ms {r.get('tools', 0):5}  {detail}")
        else:
            bad += 1
            err = str(r.get("error", "?"))
            tail = " | ".join(r.get("stderr") or [])[-160:]
            print(f"{r['name']:22} NO   {r.get('init_ms', 0):5} ms {'-':>6}  {err}")
            if tail:
                print(f"{'':22} stderr: {tail}")
    print("-" * 78)
    print(f"{len(rows) - bad}/{len(rows)} answered")
    return 0 if bad == 0 else 1


if __name__ == "__main__":
    sys.exit(main())

# time: real 2026-12-16T04:04:05.996Z  |  warped 2026-12-16T04:04:30.324Z (+00:00:16.112)  |  5.0x  |  saved 16.112s  |  real 00:00:08.056  |  modelled 00:00:24.168  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
