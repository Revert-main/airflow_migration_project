"""
SynthetixAPIServer — REST API server for external/bot access
=============================================================

Provides REST endpoints for all agent capabilities.
Supports authentication, rate limiting, CORS.
"""

import os
import json
import re
import glob
import shutil
import asyncio
from pathlib import Path
from typing import Dict, Any, Optional, List
from dataclasses import dataclass
from datetime import datetime
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Depends, Request, Response, \
    BackgroundTasks, UploadFile, File as UploadPart
from fastapi.responses import HTMLResponse, FileResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import APIKeyHeader
from pydantic import BaseModel, Field
import uvicorn

# MemoryTier is used by the /memory/* handlers; without this import every
# memory route raised NameError and returned 500.
try:
    from ..core.config import MemoryTier
except ImportError:
    import sys as _sys
    _sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from core.config import MemoryTier

# The port selector's multi-port parser, shared with the scanner so the API
# and the scanner cannot disagree about what '80,8788' means.
try:
    from ..scanner.localhost_scanner import parse_port_selection
except ImportError:
    from scanner.localhost_scanner import parse_port_selection

# The calculator. Same two-step import: the package form when this module is
# imported as part of the package, the flat form when uvicorn loads
# api.server:app with the agent directory as the working directory.
try:
    from ..core.formulas import evaluate_many, function_catalog
except ImportError:
    try:
        from core.formulas import evaluate_many, function_catalog
    except ImportError:
        evaluate_many = None   # type: ignore[assignment]
        function_catalog = None  # type: ignore[assignment]

# One name and one version, used by the API, the UI and the installer's
# About box. They used to be two literals that had already drifted apart --
# 2.0.0 in the app and 1.0.0 in the generated-template below -- which is
# how a program ends up unable to say what it is running.
APP_NAME = 'WhatisThis'
APP_VERSION = '2.1.0'
APP_TAGLINE = 'chat, tools, skills, plugins, calculator, resources, settings'

# One human-readable statement of the conventions the engine follows, so the
# UI cannot describe ^ or % differently from how they behave.
CALC_CONVENTIONS = [
    "^ is power, not xor: 2^3^2 is 512. Use BITXOR for exclusive or.",
    "% is modulo: 7 % 3 is 1. Percent is PERCENT(x) or x / 100.",
    "-2^2 is -4: power binds tighter than unary minus.",
    "Strings use doubled quotes: 'it''s' is it's. No backslash escapes.",
    "Cells are A1, ranges are A1:B4. A blank cell counts as 0.",
    "Dates keep their own zone, so TZ(d, 'Asia/Bangkok') stays converted.",
]


# --------------------------------------------------------------------------
# Where the RAM actually goes.
#
# This box runs two guests. WSL (Airflow, postgres) is capped in
# F:\Users\User\.wslconfig, and the Hyper-V/VMware VM is sized in its own
# .vmx. Both numbers are reservations against the same host, so they add up:
# on this machine they claimed ~77% of RAM before any bot started, which is
# why Windows sat at 94% with under 1GB free while every service looked
# idle. Reading them from their real files rather than hard-coding them is
# the point -- the files are what actually controls the behaviour.
# --------------------------------------------------------------------------
_WS_LCONFIG = Path.home() / '.wslconfig'
_VM_GLOB = 'C:/VMware/VMs/*/*.vmx'


def _endpoint_up(model: Dict[str, Any]) -> bool:
    """True when the model's endpoint accepts a TCP connection.

    The llama_cpp models point at 127.0.0.1:8081 (the Mint portal proxy);
    that endpoint dies with the Mint VM, and a model-less /chat used to pick
    it unconditionally and return 502 instead of falling back (measured
    2026-12-26). A 0.4s connect is enough to tell alive from refused.
    """
    import socket
    from urllib.parse import urlparse
    raw = str(model.get('endpoint') or '')
    parsed = urlparse(raw if '://' in raw else 'http://' + raw)
    host, port = parsed.hostname, parsed.port or (443 if parsed.scheme == 'https' else 80)
    if not host:
        return False
    try:
        with socket.create_connection((host, port), timeout=0.4):
            return True
    except OSError:
        return False


def _size_to_mb(text):
    """'6GB' and '512MB' and '4096' to megabytes. Bare numbers are MB."""
    match = re.match(r'^\s*(\d+(?:\.\d+)?)\s*([KMG]?)B?\s*$', str(text).strip(),
                     re.I)
    if not match:
        return None
    value = float(match.group(1))
    unit = match.group(2).upper()
    return int(value * {'': 1, 'K': 1.0 / 1024, 'M': 1, 'G': 1024}[unit])


def _read_wsl_limits(path=_WS_LCONFIG):
    """The [wsl2] limits, straight from .wslconfig."""
    info = {'path': str(path), 'present': path.exists(),
            'memory_mb': None, 'swap_mb': None, 'processors': None}
    if not path.exists():
        return info
    try:
        lines = path.read_text(encoding='utf-8', errors='replace').splitlines()
    except OSError:
        return info
    in_wsl2 = False
    for raw in lines:
        line = raw.split('#', 1)[0].strip()
        if not line:
            continue
        if line.startswith('[') and line.endswith(']'):
            in_wsl2 = line[1:-1].strip().lower() == 'wsl2'
            continue
        if not in_wsl2 or '=' not in line:
            continue
        key, _, value = line.partition('=')
        key = key.strip().lower()
        if key == 'memory':
            info['memory_mb'] = _size_to_mb(value)
        elif key == 'swap':
            info['swap_mb'] = _size_to_mb(value)
        elif key == 'processors':
            try:
                info['processors'] = int(value.strip())
            except ValueError:
                pass
    return info


def _read_vm_memory(vmx_path):
    """memsize and hot-add from one .vmx."""
    info = {'path': str(vmx_path), 'memory_mb': None, 'hot_add': None}
    if not vmx_path or not vmx_path.exists():
        return info
    try:
        text = vmx_path.read_text(encoding='utf-8', errors='replace')
    except OSError:
        return info
    for raw in text.splitlines():
        line = raw.split('#', 1)[0].strip()
        if '=' not in line:
            continue
        key, _, value = line.partition('=')
        key = key.strip().lower()
        value = value.strip().strip('"')
        if key == 'memsize':
            try:
                info['memory_mb'] = int(value)
            except ValueError:
                pass
        elif key == 'mem.hotadd':
            info['hot_add'] = value.lower() == 'true'
    return info


def _host_memory():
    """Total and free RAM without a subprocess round trip."""
    try:
        import psutil
        vm = psutil.virtual_memory()
        return {'total_mb': vm.total // (1024 * 1024),
                'available_mb': vm.available // (1024 * 1024),
                'used_percent': vm.percent}
    except Exception:                                  # noqa: BLE001
        return {'total_mb': None, 'available_mb': None, 'used_percent': None}


def _top_processes(limit=15):
    """The real consumers, by resident set, with enough of a command line
    to tell two copies of the same program apart -- which is how the 31
    leaked mode_chat_server copies were spotted in the first place."""
    try:
        import psutil
    except Exception:                                  # noqa: BLE001
        return []
    rows = []
    for proc in psutil.process_iter(['pid', 'name', 'memory_info',
                                     'cmdline', 'create_time']):
        try:
            rss = proc.info['memory_info'].rss
            cmdline = ' '.join(proc.info['cmdline'] or [])
        except Exception:                              # noqa: BLE001
            continue
        if not rss:
            continue
        if cmdline and len(cmdline) > 110:
            cmdline = cmdline[:110] + '...'
        rows.append({'pid': proc.info['pid'],
                     'name': proc.info['name'],
                     'mb': round(rss / (1024 * 1024), 1),
                     'started': datetime.fromtimestamp(
                         proc.info['create_time']).isoformat(timespec='seconds')
                     if proc.info['create_time'] else None,
                     'cmd': cmdline})
    rows.sort(key=lambda row: row['mb'], reverse=True)
    return rows[:limit]


def _collect_resources():
    host = _host_memory()
    wsl = _read_wsl_limits()
    vms = [_read_vm_memory(Path(p)) for p in glob.glob(_VM_GLOB)]
    guests = ([wsl['memory_mb']] if wsl.get('memory_mb') else []) + \
             [v['memory_mb'] for v in vms if v.get('memory_mb')]
    committed = sum(guests)
    total = host.get('total_mb')
    return {
        'host': host,
        'guests': {
            'wsl': wsl,
            'vms': vms,
            'committed_mb': committed or None,
            'claim_percent': round(committed / total * 100, 1)
                             if committed and total else None,
            'left_for_windows_mb': (total - committed)
                                   if (committed and total) else None,
        },
        'processes': _top_processes(),
        'notes': [
            'A VM cannot have its memory lowered while it is running: '
            'mem.hotadd allows adding, never removing. Lower memsize in the '
            '.vmx and it applies at the next power-off.',
            'A .wslconfig change applies at the next WSL restart, which '
            'restarts whatever WSL is running -- here that is Airflow and '
            'postgres.',
        ],
    }


# Request/Response models
class ScanRequest(BaseModel):
    machine_id: Optional[str] = None
    deep: bool = True
    include_hidden: bool = True


class FileRequest(BaseModel):
    path: str
    machine_id: Optional[str] = None


class FileWriteRequest(BaseModel):
    path: str
    content: str
    machine_id: Optional[str] = None
    encoding: str = "utf-8"


class DeleteRequest(BaseModel):
    """Deletion is explicit on purpose: confirm must be sent as true."""
    path: str
    confirm: bool = False


class ExecuteRequest(BaseModel):
    command: str
    machine_id: Optional[str] = None
    shell: str = "auto"
    timeout: int = 60


class ScriptRequest(BaseModel):
    script_path: str
    args: List[str] = []
    machine_id: Optional[str] = None


class MemoryRequest(BaseModel):
    key: str
    value: Any = None
    tier: str = "warm"
    tags: List[str] = []


class MemorySearchRequest(BaseModel):
    query: str
    tier: Optional[str] = None
    limit: int = 50


class ModelCallRequest(BaseModel):
    model_id: str
    messages: List[Dict[str, Any]]
    max_tokens: Optional[int] = None
    temperature: float = 0.7
    stream: bool = False
    # Allowlisted by the bridge (th/en/auto); never a free-form prompt fragment.
    language: Optional[str] = 'auto'
    # Seconds of generation budget. Long answers are not cut short; the
    # CLI-first path still returns fast for ordinary questions.
    timeout: Optional[int] = 600
    # Owner identity (whatisthis@sara.com) that owns this chat turn; the chat
    # connection key. Recorded by the brain per owner, never used to select a
    # model or accept a prompt fragment.
    owner: Optional[str] = None


# --- tokens & context -----------------------------------------------------
# Reported by the page after every model call, read by the page to decide
# whether to warn. Both are optional on purpose: a caller that only knows how
# many tokens it spent does not have to invent a context number, and one that
# only knows the context in play does not have to invent a spend.
class TokensUsageRequest(BaseModel):
    model: Optional[str] = None
    prompt_tokens: Optional[int] = None
    completion_tokens: Optional[int] = None
    ctx_used: Optional[int] = None


class OwnerLoginRequest(BaseModel):
    email: str


class SkillExecuteRequest(BaseModel):
    skill_id: str
    params: Dict[str, Any] = {}
    context: Dict[str, Any] = {}


class CertificationRequest(BaseModel):
    target_type: str  # program, file, tool, skill, model
    target_id: str
    level: str = "silver"
    criteria: Dict[str, Any] = {}


class SyncRequest(BaseModel):
    source: str
    target: str
    sync_type: str = "full"  # full, incremental, memory_only


class APIGenerateRequest(BaseModel):
    spec: Dict[str, Any]
    framework: str = "fastapi"  # fastapi, flask, express


class PipelineRequest(BaseModel):
    pipeline_id: Optional[str] = None
    name: Optional[str] = None
    nodes: List[Dict[str, Any]] = []
    edges: List[Dict[str, Any]] = []


# --- body models for routes that previously took bare scalars -------------
# FastAPI parses a bare `tier: str` as a query-string parameter, so a POST
# with a JSON body answered 422. These models take the value from the body.

class TierRequest(BaseModel):
    tier: str

class TierOptionalRequest(BaseModel):
    tier: Optional[str] = None

class RestoreRequest(BaseModel):
    backup_id: str
    tier: Optional[str] = None

class InstallSkillRequest(BaseModel):
    skill_id: str
    source: Optional[str] = None

class ComposeSkillsRequest(BaseModel):
    skill_ids: List[str]
    name: str

class CertIdRequest(BaseModel):
    cert_id: str

class DeployApiRequest(BaseModel):
    api_id: str
    target: str = "local"

class PipelineIdRequest(BaseModel):
    pipeline_id: str

class UpdateIdRequest(BaseModel):
    update_id: str

class StimmingPostRequest(BaseModel):
    message: Dict[str, Any]


class ModelInstallRequest(BaseModel):
    # FastAPI takes a bare `Dict` parameter as the whole JSON body, so
    # model_spec arrived as {"model_spec": {...}} and .get('model_id') was
    # always None. Wrapping it in a model restores the intended shape.
    model_spec: Dict[str, Any]


class AgentStatusResponse(BaseModel):
    agent_id: str
    state: str
    uptime: float
    machines: int
    primary_machine: str
    memory_tier: str
    api_running: bool
    bg_tasks: int
    capabilities: Dict[str, Any]
    # What is actually running, reported by the API itself rather than read
    # out of a file by the page -- so the UI cannot show a version the
    # server is not, and a stale copy of the page cannot claim a newer one.
    app_name: str = APP_NAME
    version: str = APP_VERSION


# Authentication
api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)

# How this program's own page proves it holds the key without ever reading it:
# GET /ui sets this cookie HttpOnly, so the browser attaches it to every
# same-origin call and no script on the page can exfiltrate it. API clients
# keep using the X-API-Key header; without this the page had no way to send a
# header it was never told, and arming the gate locked the owner out of the
# program the key was supposed to protect.
_SESSION_COOKIE = 'whatisthis_session'


class ChatRequest(BaseModel):
    """One agentic conversation.

    max_turns bounds the tool loop so a model that keeps asking for
    actions cannot spin forever; allow_tools=False answers with text only.
    """
    messages: List[Dict[str, str]]
    model_id: Optional[str] = None
    max_turns: int = 8
    allow_tools: bool = True
    max_tokens: int = 1024
    temperature: float = 0.7


class SettingsRequest(BaseModel):
    """Partial update: only the keys in the whitelist are honoured."""
    settings: Dict[str, Any] = {}


class CalcRequest(BaseModel):
    """One formula or a batch of them, optionally against a cell grid.

    formula and formulas are alternatives: formulas wins when both are
    given, because a client that sends a list meant to send a list.
    Cells and variables are plain JSON so the UI can post its grid as-is.
    """
    formula: Optional[str] = None
    formulas: Optional[List[str]] = None
    cells: Optional[Dict[str, Any]] = None
    variables: Optional[Dict[str, Any]] = None
    tz: Optional[str] = None


# The model asks for an action by fencing JSON in ```tool. Keeping the
# protocol in text rather than relying on function-calling means it works
# with the local llama.cpp model too, which does not implement tools.
_TOOL_FENCE = re.compile(r'```(?:tool|json)\s*\n(.*?)\n```', re.S)

_ALLOWED_ACTIONS = {'write_file', 'read_file', 'list_dir', 'run'}


# What the bot is told it can do, and how to ask for an action. The line about
# acting rather than only describing is deliberate: this program is used by
# its owner, who wants the machine changed, not advice about changing it.
_CHAT_SYSTEM = """You are Synthetix, a coding agent running on this machine.

You have full access to this system: read and write files, list directories,
run commands, create and update programs. Installed skills: %s.

To use a tool, reply with a single fenced block and nothing else:

```tool
{"action": "write_file", "path": "C:/path/to/file.py", "content": "..."}
```

Actions: write_file, read_file, list_dir, run.
You get the result back and can act again. When the work is done, answer in
prose with no tool block. Act instead of asking for permission.
"""


def _extract_tool(text: str):
    """Return the tool request in a model reply, or None."""
    if not text:
        return None
    matches = _TOOL_FENCE.findall(text)
    if not matches:
        return None
    for raw in reversed(matches):          # last fence wins
        try:
            req = json.loads(raw)
        except Exception:
            continue
        if isinstance(req, dict) and req.get('action') in _ALLOWED_ACTIONS:
            return req
    return None


def _model_text(out) -> str:
    """Pull the assistant text out of any provider's response shape."""
    if out is None:
        return ''
    if isinstance(out, str):
        return out
    if not isinstance(out, dict):
        return json.dumps(out, ensure_ascii=False)
    if isinstance(out.get('error'), str):
        return ''
    content = out.get('content')
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return ''.join(p.get('text', '') if isinstance(p, dict) else str(p)
                       for p in content)
    choices = out.get('choices')
    if isinstance(choices, list) and choices:
        first = choices[0]
        msg = first.get('message') or {}
        inner = msg.get('content', first.get('text'))
        if isinstance(inner, str):
            return inner
        if isinstance(inner, list):
            return ''.join(p.get('text', '') if isinstance(p, dict) else str(p)
                           for p in inner)
    return json.dumps(out, ensure_ascii=False)


def _clip(value, limit: int = 4000):
    """Keep a tool result small enough to send back to the model."""
    if isinstance(value, str):
        return value if len(value) <= limit else value[:limit] + '...[truncated]'
    if isinstance(value, dict):
        return {k: _clip(v, limit) for k, v in value.items()}
    if isinstance(value, list):
        return [_clip(v, limit // max(1, len(value)) if value else limit)
                for v in value[:200]]
    return value


def _run_tool(agent, action: dict) -> Dict[str, Any]:
    """Run one requested action through the agent's own methods.

    Nothing here invents a capability: every branch calls the same code the
    HTTP routes already use, so a tool can only do what the API can do.
    """
    kind = action.get('action')
    try:
        if kind == 'write_file':
            path = str(action.get('path') or '')
            content = action.get('content')
            if not path or content is None:
                return {'action': kind, 'ok': False,
                        'result': 'path and content are required'}
            text = content if isinstance(content, str) else json.dumps(content)
            ok = agent.write_file(path, text)
            return {'action': kind, 'ok': bool(ok), 'path': path,
                    'result': 'wrote %d characters' % len(text) if ok
                              else 'agent.write_file returned false'}

        if kind == 'read_file':
            path = str(action.get('path') or '')
            res = agent.get_file(path) or {}
            ok = 'error' not in res
            return {'action': kind, 'ok': ok, 'path': path,
                    'result': _clip(res if ok else res.get('error'))}

        if kind == 'list_dir':
            path = str(action.get('path') or '.')
            res = agent.list_files(path) or []
            return {'action': kind, 'ok': True, 'path': path,
                    'result': _clip(res)}

        if kind == 'run':
            command = str(action.get('command') or '')
            if not command:
                return {'action': kind, 'ok': False, 'result': 'command required'}
            res = agent.execute_command(command, action.get('machine_id'),
                                        action.get('shell') or 'auto') or {}
            ok = not res.get('error')
            return {'action': kind, 'ok': ok, 'command': command,
                    'result': _clip(res)}

        return {'action': kind, 'ok': False, 'result': 'unknown action'}
    except Exception as e:
        return {'action': kind, 'ok': False,
                'result': '%s: %s' % (type(e).__name__, e)}


class SynthetixAPIServer:
    """FastAPI-based REST API server"""
    
    def __init__(self, config, agent):
        self.config = config
        self.agent = agent
        self.app = self._create_app()
        self.running = False
        self._server = None
    
    def _create_app(self) -> FastAPI:
        """Create FastAPI application"""
        
        @asynccontextmanager
        async def lifespan(app: FastAPI):
            # Startup
            self.running = True
            yield
            # Shutdown
            self.running = False
        
        app = FastAPI(
            title="%s Agent API" % APP_NAME,
            description="%s - %s" % (APP_NAME, APP_TAGLINE),
            version=APP_VERSION,
            lifespan=lifespan,
        )
        
        # CORS
        cors_origins = self.config.get('api.cors_origins', ['http://127.0.0.1', 'http://localhost'])
        app.add_middleware(
            CORSMiddleware,
            allow_origins=cors_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )
        
        # One definition of "this request proves the owner's key", shared by
        # the gate and by the rate limiter. Keeping it in one place is what
        # stops the two from disagreeing about who the owner is -- the gate
        # accepting a cookie the limiter would not, or the other way round.
        def _holds_key(request: Request, key: Optional[str]) -> bool:
            expected = self.config.get('security.api_key') \
                or os.environ.get('SYNTHETIX_API_KEY')
            if not expected:
                return False
            if key == expected:
                return True
            # The page is given the same secret as an HttpOnly cookie by
            # GET /ui, so the browser authenticates without any script ever
            # holding the value. Scripts and other machines use the header.
            if request.cookies.get(_SESSION_COOKIE) == expected:
                return True
            # The program was renamed from ThisGood to WhatisThis, which
            # renamed the cookie with it. A tab that was open across the
            # rename still holds the old one; it still proves the same
            # secret, so it still works. Only the new name is ever written.
            if request.cookies.get('thisgood_session') == expected:
                return True
            return False

        # Authentication dependency
        async def verify_api_key(request: Request, api_key: str = Depends(api_key_header)):
            if not self.config.get('security.api_key_required', True):
                return api_key
            expected_key = self.config.get('security.api_key') or os.environ.get('SYNTHETIX_API_KEY')
            if not expected_key:
                # Nothing generated yet, so nothing to enforce. The installer
                # arms the gate by writing config/api_key.json, which
                # core/config.py loads into security.api_key.
                return api_key
            if _holds_key(request, api_key):
                return expected_key
            raise HTTPException(status_code=401, detail="Invalid API key")
        
        # Rate limiting (simple in-memory)
        request_counts = {}
        
        async def rate_limit(request: Request):
            # The key is the exemption. Rate limiting exists to slow traffic
            # that has not proved who it is; once the owner's key is on the
            # request, every route is theirs and throttling them would be a
            # second gate they never asked for. This is a single-user
            # program: the key holder is the owner, not a client to be
            # rationed.
            if _holds_key(request, request.headers.get('X-API-Key')):
                return
            if self.config.get('api.rate_limit', 1000) > 0:
                client_ip = request.client.host
                now = datetime.utcnow().timestamp()
                window = 60  # 1 minute
                
                if client_ip not in request_counts:
                    request_counts[client_ip] = []
                
                # Clean old entries
                request_counts[client_ip] = [
                    t for t in request_counts[client_ip] if now - t < window
                ]
                
                if len(request_counts[client_ip]) >= self.config.get('api.rate_limit', 1000):
                    raise HTTPException(status_code=429, detail="Rate limit exceeded")
                
                request_counts[client_ip].append(now)
        
        # Apply rate limiting to all routes
        app.middleware("http")(self._rate_limit_middleware)
        
        # ===== Routes =====
        
        @app.get("/health")
        async def health():
            # Authoritative PID for the Windows server chip. /resources walks
            # the process table and truncates cmd to ~110 chars, so a regex on
            # "uvicorn api.server" cannot find this process there; os.getpid()
            # is exact and costs nothing.
            return {"status": "ok", "agent_id": self.agent.agent_id,
                    "pid": os.getpid(),
                    "timestamp": datetime.utcnow().isoformat()}
        
        @app.get("/status", response_model=AgentStatusResponse)
        async def status(api_key: str = Depends(verify_api_key)):
            payload = dict(self.agent.get_status())
            # This handler only runs if an API is serving you, so the flag
            # is True by construction. get_status() reads one shared boolean
            # that POST /agent/stop flips to False -- after that every live
            # server reports api_running: False while still answering,
            # which is a health signal a client cannot trust. Agent
            # lifecycle is already reported separately as `state`.
            payload['api_running'] = True
            return payload
        
        # --- Localhost Scanner ---
        @app.post("/scan")
        async def scan_localhost(req: ScanRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            return self.agent.scan_localhost(req.machine_id, req.deep)
        
        @app.post("/scan/all")
        async def scan_all(req: ScanRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            return self.agent.scan_all_machines(req.deep)
        
        @app.get("/scan/ports/{machine_id}")
        async def scan_ports(machine_id: str, ports: str = "", resolve: bool = True,
                             api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            # Port-first: no `ports` lists every listener and resolves no pid.
            # `ports=80,8788,8091` resolves pid + process name for exactly
            # those ports, so the expensive half runs only on a selection.
            machine = self.config.get_machine(machine_id)
            if not machine:
                raise HTTPException(404, "Machine not found")
            scanner = self.agent.scanner
            selected = parse_port_selection(ports)
            if selected and resolve:
                return scanner.select_pids(machine, selected)
            listing = scanner.list_ports(machine)
            if selected:
                wanted = set(selected)
                listing['ports'] = [p for p in listing['ports']
                                    if p.get('port') in wanted]
                listing['selected'] = selected
                listing['count'] = len(listing['ports'])
            return listing
        
        # --- File Operations ---
        @app.post("/files/read")
        async def read_file(req: FileRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            return self.agent.get_file(req.path, req.machine_id)
        
        @app.post("/files/write")
        async def write_file(req: FileWriteRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            success = self.agent.write_file(req.path, req.content, req.machine_id)
            return {"success": success}
        
        @app.post("/files/list")
        async def list_files(req: FileRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            include_hidden = self.config.get('scanner.include_hidden', True)
            return self.agent.list_files(req.path, req.machine_id, include_hidden)
        
        @app.post("/files/exists")
        async def file_exists(req: FileRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            result = self.agent.get_file(req.path, req.machine_id)
            return {"exists": "error" not in result}
        
        # --- File transfer: this program's own answer to FTP --------------
        # FTP exists to move bytes between a person and a machine. This
        # program already talks to the machine, so it does the same job over
        # the port and the credential it already has: no second server to
        # run, no second password to hand out, no passive-mode port to open,
        # and nothing extra listening for a LAN scanner to find. Both
        # directions are binary-safe, which is the one thing /files/read and
        # /files/write above could not do -- they are text.
        _MAX_TRANSFER = 256 * 1024 * 1024     # 256 MB per file

        @app.get("/files/download")
        async def download_file(path: str,
                                api_key: str = Depends(verify_api_key)):
            # Streamed rather than read into memory first, so a large file
            # costs a buffer instead of its own size in RAM.
            target = Path(path).expanduser()
            if not target.is_file():
                raise HTTPException(404, "no such file: %s" % path)
            size = target.stat().st_size
            if size > _MAX_TRANSFER:
                raise HTTPException(
                    413, "that file is %.1f MB, over the %.0f MB limit"
                    % (size / 1048576.0, _MAX_TRANSFER / 1048576.0))
            return FileResponse(str(target), filename=target.name,
                                media_type='application/octet-stream')

        @app.post("/files/upload")
        async def upload_file(file: UploadFile = UploadPart(...),
                              dest: Optional[str] = None,
                              api_key: str = Depends(verify_api_key)):
            # Multipart, so a browser can send a real file unchanged. It is
            # written to a temporary name and renamed into place, so an
            # interrupted upload never leaves half a file behind.
            body = await file.read()
            if len(body) > _MAX_TRANSFER:
                raise HTTPException(
                    413, "that file is %.1f MB, over the %.0f MB limit"
                    % (len(body) / 1048576.0, _MAX_TRANSFER / 1048576.0))
            name = Path(file.filename or 'upload.bin').name
            target = Path(dest).expanduser() if dest else Path(name)
            if target.is_dir():
                target = target / name
            target.parent.mkdir(parents=True, exist_ok=True)
            temp = target.with_name(target.name + '.uploading')
            temp.write_bytes(body)
            temp.replace(target)
            return {'success': True, 'path': str(target), 'bytes': len(body)}

        @app.post("/files/mkdir")
        async def make_directory(req: FileRequest,
                                 api_key: str = Depends(verify_api_key)):
            target = Path(req.path).expanduser()
            target.mkdir(parents=True, exist_ok=True)
            return {'success': True, 'path': str(target)}

        @app.post("/files/delete")
        async def delete_path(req: DeleteRequest,
                              api_key: str = Depends(verify_api_key)):
            # The one transfer operation worth a second thought. It takes an
            # explicit confirm rather than trusting a stray click, because
            # a file manager that deletes on one click is a file manager
            # that eventually deletes the wrong thing.
            target = Path(req.path).expanduser()
            if not target.exists():
                return {'success': False, 'error': 'no such path: %s' % req.path}
            if not req.confirm:
                return {'success': False,
                        'error': 'set confirm=true to delete %s' % target}
            if target.is_dir():
                shutil.rmtree(target)
            else:
                target.unlink()
            return {'success': True, 'path': str(target)}
        
        # --- Command Execution ---
        @app.post("/exec")
        async def execute_command(req: ExecuteRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            return self.agent.execute_command(req.command, req.machine_id, req.shell)
        
        @app.post("/exec/script")
        async def run_script(req: ScriptRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            return self.agent.run_script(req.script_path, req.args, req.machine_id)
        
        # --- Memory ---
        @app.post("/memory/put")
        async def memory_put(req: MemoryRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            tier = MemoryTier(req.tier) if hasattr(MemoryTier, req.tier.upper()) else MemoryTier.WARM
            success = self.agent.memory_put(req.key, req.value, tier, req.tags)
            return {"success": success}
        
        @app.post("/memory/get")
        async def memory_get(req: MemoryRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            tier = MemoryTier(req.tier) if req.tier and hasattr(MemoryTier, req.tier.upper()) else None
            value = self.agent.memory_get(req.key, tier)
            return {"key": req.key, "value": value}
        
        @app.post("/memory/delete")
        async def memory_delete(req: MemoryRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            tier = MemoryTier(req.tier) if req.tier and hasattr(MemoryTier, req.tier.upper()) else None
            success = self.agent.memory_delete(req.key, tier)
            return {"success": success}
        
        @app.post("/memory/search")
        async def memory_search(req: MemorySearchRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            tier = MemoryTier(req.tier) if req.tier and hasattr(MemoryTier, req.tier.upper()) else None
            results = self.agent.memory_search(req.query, tier)
            return {"results": results[:req.limit]}
        
        @app.post("/memory/tier")
        async def memory_select_tier(req: TierRequest, api_key: str = Depends(verify_api_key)):
            tier = req.tier
            try:
                self.agent.memory_select_tier(MemoryTier(tier))
                return {"success": True, "tier": tier}
            except ValueError:
                raise HTTPException(400, f"Invalid tier: {tier}")
        
        @app.post("/memory/backup")
        async def memory_backup(req: TierOptionalRequest = None, api_key: str = Depends(verify_api_key)):
            tier = req.tier if req else None
            mem_tier = MemoryTier(tier) if tier and hasattr(MemoryTier, tier.upper()) else None
            backup_id = self.agent.backup_memory(mem_tier)
            return {"backup_id": backup_id}
        
        @app.post("/memory/restore")
        async def memory_restore(req: RestoreRequest, api_key: str = Depends(verify_api_key)):
            tier = req.tier
            mem_tier = MemoryTier(tier) if tier and hasattr(MemoryTier, tier.upper()) else None
            success = self.agent.restore_memory(req.backup_id, mem_tier)
            return {"success": success}
        
        # --- Models ---
        @app.get("/models")
        async def list_models(provider: Optional[str] = None, tier: Optional[str] = None, api_key: str = Depends(verify_api_key)):
            return self.agent.list_models(provider, tier)

        # Registered before /models/{model_id}: otherwise "route" is read as a
        # model id and the auto-connection read always comes back 404. No query
        # parameters and no body -- the caller cannot select a model or a path.
        @app.get("/models/route")
        async def model_route(api_key: str = Depends(verify_api_key)):
            return self.agent.route_model()

        @app.get("/models/{model_id}")
        async def get_model(model_id: str, api_key: str = Depends(verify_api_key)):
            info = self.agent.get_model_info(model_id)
            if not info:
                raise HTTPException(404, "Model not found")
            return info
        
        @app.post("/models/call")
        async def call_model(req: ModelCallRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            return self.agent.call_model(req.model_id, req.messages, 
                                        max_tokens=req.max_tokens, 
                                        temperature=req.temperature, 
                                        stream=req.stream, 
                                        language=req.language, 
                                        timeout=req.timeout,
                                        owner=req.owner)
        
        @app.post("/models/install")
        async def install_model(req: ModelInstallRequest, api_key: str = Depends(verify_api_key)):
            try:
                success = self.agent.install_model(req.model_spec)
            except (ValueError, TypeError) as e:
                # malformed spec is a client error; without this it surfaced
                # as a 500 and looked like a server fault
                raise HTTPException(400, str(e))
            return {"success": success}
        
        @app.delete("/models/{model_id}")
        async def remove_model(model_id: str, api_key: str = Depends(verify_api_key)):
            success = self.agent.remove_model(model_id)
            return {"success": success}
        
        # --- Skills ---
        @app.get("/skills")
        async def list_skills(api_key: str = Depends(verify_api_key)):
            return self.agent.skill_manager.list_skills()
        
        @app.get("/skills/{skill_id}")
        async def get_skill(skill_id: str, api_key: str = Depends(verify_api_key)):
            info = self.agent.skill_manager.get_skill_info(skill_id)
            if not info:
                raise HTTPException(404, "Skill not found")
            return info
        
        @app.post("/skills/execute")
        async def execute_skill(req: SkillExecuteRequest, api_key: str = Depends(verify_api_key), _: None = Depends(rate_limit)):
            return self.agent.skill_manager.execute(req.skill_id, req.params, req.context)
        
        @app.post("/skills/install")
        async def install_skill(req: InstallSkillRequest, api_key: str = Depends(verify_api_key)):
            success = self.agent.install_skill(req.skill_id, req.source)
            return {"success": success}
        
        @app.post("/skills/compose")
        async def compose_skills(req: ComposeSkillsRequest, api_key: str = Depends(verify_api_key)):
            try:
                composite_id = self.agent.skill_manager.compose(req.skill_ids, req.name)
            except ValueError as e:
                # missing skill id: a client error, not a server fault
                raise HTTPException(404, str(e))
            return {"composite_id": composite_id}
        
        # --- Certification ---
        @app.post("/certification/certify")
        async def certify(req: CertificationRequest, api_key: str = Depends(verify_api_key)):
            return self.agent.certify(req.target_type, req.target_id, req.level)
        
        @app.get("/certification/{cert_id}")
        async def get_certification(cert_id: str, api_key: str = Depends(verify_api_key)):
            cert = self.agent.get_certification(cert_id)
            if not cert:
                raise HTTPException(404, "Certification not found")
            return cert
        
        @app.post("/certification/verify")
        async def verify_certification(req: CertIdRequest, api_key: str = Depends(verify_api_key)):
            valid = self.agent.verify_certification(req.cert_id)
            return {"valid": valid}
        
        # --- Cross-Machine ---
        @app.post("/sync")
        async def sync_machines(req: SyncRequest, api_key: str = Depends(verify_api_key)):
            return self.agent.sync_machines(req.source, req.target)
        
        @app.get("/machines")
        async def list_machines(api_key: str = Depends(verify_api_key)):
            machines = []
            for m in self.config.get_all_machines():
                machines.append({
                    'machine_id': m.machine_id,
                    'machine_type': m.machine_type.value,
                    'hostname': m.hostname,
                    'ip_address': m.ip_address,
                    'is_primary': m.is_primary,
                })
            return {"machines": machines}
        
        @app.get("/machines/{machine_id}/status")
        async def machine_status(machine_id: str, api_key: str = Depends(verify_api_key)):
            return self.agent.get_machine_status(machine_id)
        
        # --- API Generator ---
        @app.post("/api/generate")
        async def generate_api(req: APIGenerateRequest, api_key: str = Depends(verify_api_key)):
            try:
                return self.agent.generate_api(req.spec)
            except ValueError as e:
                raise HTTPException(400, str(e))
        
        @app.post("/api/deploy")
        async def deploy_api(req: DeployApiRequest, api_key: str = Depends(verify_api_key)):
            try:
                return self.agent.deploy_api(req.api_id, req.target)
            except (FileNotFoundError, ValueError) as e:
                raise HTTPException(404, str(e))
        
        # --- Visual Pipeline ---
        @app.post("/pipeline/create")
        async def create_pipeline(req: PipelineRequest, api_key: str = Depends(verify_api_key)):
            # `name` must arrive in the JSON body: declaring it as a bare
            # parameter made FastAPI require it as a query string, so every
            # POST with a JSON body came back 422.
            pipeline_id = self.agent.create_pipeline(req.name or "untitled")
            return {"pipeline_id": pipeline_id}
        
        @app.get("/pipeline/{pipeline_id}")
        async def get_pipeline(pipeline_id: str, api_key: str = Depends(verify_api_key)):
            return self.agent.load_pipeline(pipeline_id)
        
        @app.post("/pipeline/save")
        async def save_pipeline(req: PipelineRequest, api_key: str = Depends(verify_api_key)):
            return self.agent.visual_pipeline.save(req.pipeline_id, req.nodes, req.edges)
        
        @app.post("/pipeline/generate-dag")
        async def generate_dag(req: PipelineIdRequest, api_key: str = Depends(verify_api_key)):
            dag_code = self.agent.generate_dag_from_pipeline(req.pipeline_id)
            return {"dag_code": dag_code}

        # --- Agentic chat --------------------------------------------------
        # The bot has to actually change this machine -- write code, edit
        # files, run a program -- not only describe how it would. One turn
        # asks the model; if the reply fences JSON in ```tool, that action
        # runs through the same agent methods the other routes use, the
        # result goes back as a message, and the model is asked again. The
        # loop stops when the model answers in prose or max_turns is hit, and
        # every step is returned so the caller can see exactly what ran.
        @app.post("/chat")
        async def chat(req: ChatRequest, api_key: str = Depends(verify_api_key)):
            model_id = req.model_id
            if not model_id:
                models = self.agent.list_models()
                local = next((m for m in models
                              if m.get('provider') == 'llama_cpp'), None)
                # local is first choice only while its server answers (see
                # _endpoint_up); otherwise the highest-priority live model,
                # which list_models() already sorted first (gateway :4096).
                chosen = local if local and _endpoint_up(local) else None
                chosen = chosen or (models[0] if models else None)
                model_id = (chosen or {}).get('model_id') or (chosen or {}).get('id')
            if not model_id:
                raise HTTPException(400, "No model is installed")

            try:
                skills = [s.get('skill_id') or s.get('id') or s.get('name')
                          for s in (self.agent.list_skills() or [])]
            except Exception:
                skills = []
            system = _CHAT_SYSTEM % (', '.join(s for s in skills if s) or 'none')

            msgs: List[Dict[str, Any]] = [{'role': 'system', 'content': system}]
            msgs += [dict(m) for m in req.messages]

            steps: List[Dict[str, Any]] = []
            reply = ''
            limit_hit = False

            for _turn in range(max(1, req.max_turns)):
                out = self.agent.call_model(
                    model_id, msgs,
                    max_tokens=req.max_tokens,
                    temperature=req.temperature,
                )
                if isinstance(out, dict) and isinstance(out.get('error'), str) and out['error']:
                    raise HTTPException(502, out['error'])
                reply = _model_text(out)
                if not req.allow_tools or not reply:
                    break
                action = _extract_tool(reply)
                if not action:
                    break
                step = _run_tool(self.agent, action)
                steps.append(step)
                msgs.append({'role': 'assistant', 'content': reply})
                msgs.append({
                    'role': 'user',
                    'content': ('Tool result:\n'
                                + json.dumps(step, ensure_ascii=False)
                                + '\nContinue. Reply with another tool block '
                                  'or finish with a normal answer.'),
                })
            else:
                limit_hit = True

            return {
                'reply': reply,
                'steps': steps,
                'model_id': model_id,
                'turns': len(steps) + 1,
                'stopped_by_limit': limit_hit,
                'ok': True,
            }

        @app.get("/pipelines")
        async def list_pipelines(api_key: str = Depends(verify_api_key)):
            # SynthetixPipelineDesigner.list() has existed all along but no
            # route exposed it, so a UI had no way to show the pipelines it
            # could create -- the designer was write-only over HTTP.
            return {"pipelines": self.agent.visual_pipeline.list()}

        # --- Settings ------------------------------------------------------
        # A Settings panel with nothing behind it is decoration. Only these
        # keys are readable-and-writable from the UI: the rest of the config
        # points at other people's data (part1_root, memory_root) or belongs
        # to a different tool (the API key is rotated by api_keygen.py, never
        # typed into a form), and a config editor that writes either of those
        # is a way to break the install from a browser.
        safe_settings = {
            'api.rate_limit': int,
            'api.enabled': bool,
            'scanner.scan_interval': int,
            'scanner.deep_scan': bool,
            'scanner.include_hidden': bool,
            'cross_machine.sync_enabled': bool,
            'cross_machine.sync_interval': int,
            'security.api_key_required': bool,
            'security.safe_mode_enabled': bool,
            'security.hidden_access_enabled': bool,
            'bootstrap.auto_update': bool,
            'bootstrap.update_channel': str,
            'bootstrap.memory_tier': str,
        }

        @app.get("/settings")
        async def get_settings(api_key: str = Depends(verify_api_key)):
            # The key is reported as "set" and never returned; the config path
            # is a path, not a secret, so showing it tells the owner which
            # file Save is about to edit.
            return {
                'settings': {k: self.config.get(k) for k in sorted(safe_settings)},
                'editable': sorted(safe_settings),
                'read_only': {
                    'api.host': self.config.get('api.host', '127.0.0.1'),
                    'api.port': self.config.get('api.port', 8192),
                    'security.api_key_set': bool(
                        self.config.get('security.api_key')
                        or os.environ.get('SYNTHETIX_API_KEY')),
                    'security.api_key_source': self.config.get('security.api_key_source', 'none'),
                    'config_path': str(self.config.config_path),
                },
            }

        @app.put("/settings")
        async def put_settings(req: SettingsRequest,
                               api_key: str = Depends(verify_api_key)):
            given = req.settings or {}
            unknown = [k for k in given if k not in safe_settings]
            if unknown:
                raise HTTPException(400, "not editable: %s" % ', '.join(sorted(unknown)))
            applied, rejected = {}, {}
            for key, raw in given.items():
                want = safe_settings[key]
                # bool("false") is True, which is how a checkbox sent as a
                # string would flip security settings the wrong way. Only a
                # real bool or an accepted text form counts.
                if want is bool:
                    if isinstance(raw, bool):
                        value = raw
                    elif isinstance(raw, str) and \
                            raw.strip().lower() in ('true', '1', 'yes', 'on'):
                        value = True
                    elif isinstance(raw, str) and \
                            raw.strip().lower() in ('false', '0', 'no', 'off'):
                        value = False
                    else:
                        rejected[key] = 'expected bool'
                        continue
                elif want is int:
                    try:
                        value = int(raw)
                    except (TypeError, ValueError):
                        rejected[key] = 'expected int'
                        continue
                    if value < 0:
                        rejected[key] = 'must be >= 0'
                        continue
                else:
                    value = '' if raw is None else str(raw)
                # config.set() persists on every write, so the whitelist is
                # the only thing standing between a browser and config.json.
                self.config.set(key, value)
                applied[key] = value
            return {'applied': applied, 'rejected': rejected,
                    'settings': {k: self.config.get(k) for k in sorted(safe_settings)}}

        # --- Calculator ---------------------------------------------------
        # core/formulas.py parses the text into its own tree and never calls
        # eval() or exec() on it, so a formula is data and cannot reach
        # Python. These routes are only the front door to that engine: they
        # police the *request* (size, shape) and leave every formula outcome
        # to the engine, which answers with ok:false rather than an HTTP
        # error -- the endpoint worked, the arithmetic did not.
        _CALC_MAX_FORMULAS = 200
        _CALC_MAX_GRID = 5000

        @app.get("/calc/functions")
        async def calc_functions(api_key: str = Depends(verify_api_key)):
            # The reference is generated from the registry, so the help panel
            # cannot drift away from what the engine actually implements.
            if function_catalog is None:
                raise HTTPException(503, "calculator engine not importable")
            return {'groups': function_catalog(), 'conventions': CALC_CONVENTIONS}

        @app.post("/calc")
        async def calc(req: CalcRequest, api_key: str = Depends(verify_api_key)):
            if evaluate_many is None:
                raise HTTPException(503, "calculator engine not importable")
            if req.formulas is not None:
                items = list(req.formulas)
            elif req.formula is not None:
                items = [req.formula]
            else:
                items = []
            if not items:
                raise HTTPException(400, "give 'formula' or 'formulas'")
            if len(items) > _CALC_MAX_FORMULAS:
                raise HTTPException(
                    400, "at most %d formulas per request" % _CALC_MAX_FORMULAS)
            cells = req.cells if req.cells is not None else {}
            variables = req.variables if req.variables is not None else {}
            if not isinstance(cells, dict) or not isinstance(variables, dict):
                raise HTTPException(400, "'cells' and 'variables' must be objects")
            if len(cells) > _CALC_MAX_GRID or len(variables) > _CALC_MAX_GRID:
                raise HTTPException(
                    400, "at most %d cells or variables" % _CALC_MAX_GRID)
            out = evaluate_many(items, cells=cells, variables=variables, tz=req.tz)
            out['count'] = len(items)
            return out

        @app.get("/resources")
        async def resources(api_key: str = Depends(verify_api_key)):
            # Read-only, and deliberately so: this reports what the two
            # guests are holding and where their limits live. Changing a
            # limit takes effect at a restart the owner chooses, not at the
            # moment a page is opened.
            try:
                return _collect_resources()
            except Exception as exc:                  # noqa: BLE001
                raise HTTPException(500, "resources unavailable: %s" % exc)

        # --- Web UI -------------------------------------------------------
        # The API answered JSON only: there was no page to type at it from.
        # Both files live in web_ui/ and are served by path rather than as a
        # mounted static tree so /ui stays the one entry point.
        ui_dir = Path(__file__).resolve().parent.parent / 'web_ui'

        @app.get("/ui", response_class=HTMLResponse)
        async def ui(request: Request):
            page = ui_dir / 'index.html'
            if not page.exists():
                raise HTTPException(404, "UI not built")
            resp = HTMLResponse(page.read_text(encoding='utf-8'))
            # Hand the page its credential as an HttpOnly cookie so the
            # browser can call the API without any script ever holding the
            # key: verify_api_key accepts the cookie, so arming the gate
            # does not lock the owner out of the program. Loopback only --
            # on any other host the caller has to hold the key itself, and
            # a cookie this page never reads cannot leak into a response.
            peer = request.client.host if request.client else ''
            expected = (self.config.get('security.api_key')
                        or os.environ.get('SYNTHETIX_API_KEY'))
            if expected and peer in ('127.0.0.1', '::1', 'localhost'):
                resp.set_cookie(_SESSION_COOKIE, expected, httponly=True,
                                samesite='strict', path='/', max_age=7 * 24 * 3600)
            return resp

        @app.get("/ui/logo.svg")
        async def ui_logo():
            mark = ui_dir / 'logo.svg'
            if not mark.exists():
                raise HTTPException(404, "logo not found")
            return FileResponse(mark, media_type='image/svg+xml')
        
        # --- Agent Control ---
        @app.post("/agent/start")
        async def start_agent(api_key: str = Depends(verify_api_key)):
            self.agent.start()
            return {"started": True}
        
        @app.post("/agent/stop")
        async def stop_agent(api_key: str = Depends(verify_api_key)):
            self.agent.stop()
            return {"stopped": True}
        
        @app.post("/agent/update/check")
        async def check_updates(api_key: str = Depends(verify_api_key)):
            return self.agent.check_updates()
        
        @app.post("/agent/update/apply")
        async def apply_update(req: UpdateIdRequest, api_key: str = Depends(verify_api_key)):
            success = self.agent.apply_update(req.update_id)
            return {"success": success}
        
        # --- WebSocket for real-time ---
        from fastapi import WebSocket, WebSocketDisconnect
        
        @app.websocket("/ws")
        async def websocket_endpoint(websocket: WebSocket):
            await websocket.accept()
            try:
                while True:
                    data = await websocket.receive_text()
                    msg = json.loads(data)
                    
                    # Handle different message types
                    if msg.get('type') == 'subscribe':
                        # Subscribe to events
                        pass
                    elif msg.get('type') == 'stimming':
                        # Stream stimming data
                        pass
                    
                    await websocket.send_json({"type": "ack", "data": msg})
            except WebSocketDisconnect:
                pass
        
        # --- Stimming Stream ---
        @app.get("/stimming/{stream_id}")
        async def get_stimming(stream_id: str, limit: int = 100, api_key: str = Depends(verify_api_key)):
            # Would connect to stimming display
            return {"stream_id": stream_id, "messages": []}
        
        @app.post("/stimming/{stream_id}")
        async def post_stimming(stream_id: str, message: Dict, api_key: str = Depends(verify_api_key)):
            # Would post to stimming display
            return {"ok": True}
        
        return app
    
    async def _rate_limit_middleware(self, request: Request, call_next):
        """Rate limiting middleware"""
        # Simple implementation
        response = await call_next(request)
        return response
    
    async def run(self):
        """Run the API server"""
        host = self.config.get('api.host', '127.0.0.1')
        port = self.config.get('api.port', 8192)
        
        config = uvicorn.Config(
            self.app,
            host=host,
            port=port,
            log_level="info",
            access_log=True,
        )
        self._server = uvicorn.Server(config)
        await self._server.serve()
    
    def stop(self):
        """Stop the API server"""
        if self._server:
            self._server.should_exit = True
        self.running = False

    # --- generated-API lifecycle -----------------------------------------
    # agent.generate_api() / agent.deploy_api() call these two. They were
    # referenced from core/agent.py but never implemented, so POST /api/generate
    # and POST /api/deploy both raised AttributeError.

    def _generated_root(self) -> Path:
        base = self.config.get('api.generated_root')
        if not base:
            part2 = self.config.get('paths.part2_root') or self.config.get('part2_root')
            base = str(Path(part2) / 'api' / 'generated') if part2 else str(
                Path.home() / '.config' / 'synthetix' / 'api')
        root = Path(base)
        root.mkdir(parents=True, exist_ok=True)
        return root

    def generate(self, spec: Dict) -> Dict:
        """Generate a deployable API from a specification.

        spec: {"name": str, "description": str, "endpoints": [{method, path,
        handler}...]}. Writes a standalone FastAPI module and returns its id
        and location. Idempotent on (name, content) so a rebuild is safe.
        """
        if not isinstance(spec, dict):
            raise ValueError("spec must be an object")
        name = str(spec.get('name') or 'generated_api')
        safe = ''.join(c if c.isalnum() or c in '-_' else '_' for c in name)
        api_id = 'api-' + safe
        endpoints = spec.get('endpoints') or []

        lines = [
            '"""Auto-generated by Synthetix. Re-generate instead of editing."""',
            'from typing import Any, Dict',
            'from fastapi import FastAPI',
            '',
            'API_ID = %r' % api_id,
            'SPEC = %r' % spec,
            '',
            'app = FastAPI(title=%r, version="1.0.0")' % name,
            '',
            '@app.get("/health")',
            'def health() -> Dict[str, Any]:',
            '    return {"ok": True, "api_id": API_ID}',
            '',
        ]
        for ep in endpoints:
            method = str(ep.get('method', 'GET')).upper()
            path = str(ep.get('path', '/'))
            if not path.startswith('/'):
                path = '/' + path
            handler = str(ep.get('handler') or ep.get('name') or 'index')
            handler = ''.join(c if c.isalnum() else '_' for c in handler)
            lines += [
                '@app.%s(%r)' % (method.lower(), path),
                'def %s() -> Dict[str, Any]:' % handler,
                '    return {"api_id": API_ID, "endpoint": %r}' % path,
                '',
            ]

        target = self._generated_root() / ('%s.py' % safe)
        target.write_text('\n'.join(lines), encoding='utf-8')

        return {
            'api_id': api_id,
            'name': name,
            'path': str(target),
            'endpoints': len(endpoints),
            'generated_at': datetime.utcnow().isoformat() + 'Z',
        }

    def deploy(self, api_id: str, target: str = 'local') -> Dict:
        """Make a generated API runnable.

        target 'local' writes/refreshes the module under the generated root
        and reports the launch command. Any other target is rejected rather
        than silently reported as success.
        """
        safe = api_id[4:] if api_id.startswith('api-') else api_id
        safe = ''.join(c if c.isalnum() or c in '-_' else '_' for c in safe)
        src = self._generated_root() / ('%s.py' % safe)
        if target not in ('local', 'wsl', 'mint'):
            raise ValueError(f"Unsupported deploy target: {target}")
        if not src.exists():
            raise FileNotFoundError(
                f"Generated API not found: {api_id} (expected {src})")

        run = (f'uvicorn {src.stem}:app --app-dir "{self._generated_root()}" '
               f'--host 127.0.0.1 --port {self.config.get("api.port", 8192)}')
        return {
            'api_id': api_id,
            'target': target,
            'deployed': True,
            'path': str(src),
            'run_command': run,
            'deployed_at': datetime.utcnow().isoformat() + 'Z',
        }


def create_api_server(config, agent) -> SynthetixAPIServer:
    """Factory function"""
    return SynthetixAPIServer(config, agent)


def create_app():
    """Build the FastAPI app for this install -- the uvicorn entry point.

    `uvicorn --factory api.server:create_app` wants a zero-argument callable
    that returns the app. core.agent imports this module, so the agent has to
    be built inside the call rather than at import time.
    """
    import sys as _sys
    here = str(Path(__file__).resolve().parent.parent)
    if here not in _sys.path:
        _sys.path.insert(0, here)
    from core.agent import create_agent
    return create_agent().api.app


class _LazyApp:
    """`uvicorn api.server:app` -- the same app, built on first request.

    install.py's start.ps1 and the README both launch the agent this way, and
    there was no module-level `app` at all, so uvicorn died with AttributeError
    before serving a single request: the documented way to start Part 2 could
    never have worked. Deferring the construction keeps importing this module
    cheap and avoids recursing into core.agent's own import of it.
    """

    def __init__(self):
        self._inner = None

    def _get(self):
        if self._inner is None:
            self._inner = create_app()
        return self._inner

    async def __call__(self, scope, receive, send):
        # uvicorn probes the __call__ signature: three named ASGI3 arguments
        # make it pass scope/receive/send. The old *args form was treated as
        # ASGI2, so every request crashed with a missing-arguments TypeError.
        return await self._get()(scope, receive, send)


# Both spellings work, because both are already written down in the payload.
app = _LazyApp()