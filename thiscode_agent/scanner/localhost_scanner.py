"""
SynthetixScanner — Localhost scanner for Windows and Linux (Mint/WSL)
======================================================================

Deep scanning capabilities:
- Port scanning with service detection
- Process enumeration
- File system access (including hidden)
- Registry access (Windows)
- System info collection
- Safe mode / hidden path access
- Cross-machine scanning via SSH/WinRM
"""

import os
import re
import sys
import json
import subprocess
import socket
import threading
import platform
import psutil
from pathlib import Path
from typing import Dict, Any, Optional, List
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from concurrent.futures import ThreadPoolExecutor, as_completed


class MachineType(Enum):
    # NOTE: values match core.config.MachineType. Comparisons in this module
    # go through _mt() so they work with either enum class identity.
    WINDOWS = "windows"
    LINUX = "linux"
    WSL = "wsl"
    MINT = "mint"


def _mt(value) -> str:
    """Normalize MachineType (any enum class) or str to its string value."""
    return value.value if isinstance(value, Enum) else str(value)


@dataclass
class PortInfo:
    """Port scan result"""
    port: int
    protocol: str  # tcp, udp
    state: str  # open, closed, filtered, listening
    service: str = ""
    version: str = ""
    process_id: int = 0
    process_name: str = ""
    address: str = ""
    # False on a port-first listing: the port is known, its owner is not.
    # True once the caller selected this port and the pid was looked up.
    pid_resolved: bool = False
    note: str = ""


def parse_port_selection(value) -> List[int]:
    """Normalize a multi-port selection to sorted unique valid ports.

    Accepts an int, a list/tuple/set of ints or strings, or one string such as
    '80,8788 8091' or '8000-8010'. Anything that is not a real port number is
    dropped rather than guessed: a typo must not silently become port 0.
    """
    if value is None:
        return []
    if isinstance(value, int):
        items = [str(value)]
    elif isinstance(value, str):
        items = [value]
    else:
        items = [str(v) for v in value]
    out = set()
    for chunk in items:
        for part in chunk.replace(';', ',').split(','):
            for token in part.split():
                token = token.strip()
                if not token:
                    continue
                if '-' in token:
                    lo_s, _, hi_s = token.partition('-')
                    if lo_s.isdigit() and hi_s.isdigit():
                        lo, hi = int(lo_s), int(hi_s)
                        if lo > hi:
                            lo, hi = hi, lo
                        out.update(range(max(1, lo), min(65535, hi) + 1))
                    continue
                if token.isdigit():
                    port = int(token)
                    if 1 <= port <= 65535:
                        out.add(port)
    return sorted(out)


@dataclass
class ServiceInfo:
    """Detected service"""
    name: str
    port: int
    protocol: str
    version: str = ""
    banner: str = ""
    confidence: float = 0.0


@dataclass
class ProcessInfo:
    """Process information"""
    pid: int
    name: str
    exe: str = ""
    cmdline: List[str] = field(default_factory=list)
    username: str = ""
    cpu_percent: float = 0.0
    memory_mb: float = 0.0
    status: str = ""
    create_time: float = 0.0
    connections: List[Dict] = field(default_factory=list)
    open_files: List[str] = field(default_factory=list)


@dataclass
class ScanResult:
    """Complete scan result"""
    machine_id: str
    machine_type: str
    hostname: str
    ip_address: str
    scan_time: str
    ports: List[PortInfo] = field(default_factory=list)
    services: List[ServiceInfo] = field(default_factory=list)
    processes: List[ProcessInfo] = field(default_factory=list)
    system_info: Dict[str, Any] = field(default_factory=dict)
    hidden_files: List[str] = field(default_factory=list)
    safe_mode_paths: List[str] = field(default_factory=list)
    errors: List[str] = field(default_factory=list)


class SynthetixScanner:
    """Localhost scanner for Windows and Linux"""
    
    def __init__(self, config):
        self.config = config
        self.machine_type = self._detect_machine_type()
        self._executor = ThreadPoolExecutor(max_workers=10)
    
    def _detect_machine_type(self) -> MachineType:
        """Detect the machine type of the process we are running on.

        Note: the presence of WSL on a Windows host does NOT make this process
        WSL. Only platform.system() decides; WSL availability is recorded
        separately in self.wsl_available.
        """
        system = platform.system().lower()
        self.wsl_available = False
        if system == 'windows':
            try:
                result = subprocess.run(['wsl', '-l', '-v'], capture_output=True,
                                        text=True, timeout=5)
                self.wsl_available = 'Ubuntu-26.04' in (result.stdout or '')
            except Exception:
                pass
            return MachineType.WINDOWS
        else:
            # Check for Mint
            try:
                with open('/etc/os-release', 'r') as f:
                    if 'mint' in f.read().lower():
                        return MachineType.MINT
            except Exception:
                pass
            return MachineType.LINUX
    
    def scan(self, machine_config, deep: bool = True, include_hidden: bool = True,
             include_files: bool = False) -> ScanResult:
        """Perform comprehensive scan.

        include_files=False by default: opening every handle of every process
        costs ~80s on this host and is only useful for forensics.
        """
        result = ScanResult(
            machine_id=machine_config.machine_id,
            machine_type=machine_config.machine_type.value,
            hostname=machine_config.hostname,
            ip_address=machine_config.ip_address,
            scan_time=datetime.utcnow().isoformat() + 'Z',
        )
        
        try:
            # System info
            result.system_info = self._get_system_info(machine_config)
            
            # Port scan
            result.ports = self._scan_ports(machine_config)
            
            # Service detection
            if deep:
                result.services = self._detect_services(machine_config, result.ports)
            
            # Process enumeration
            result.processes = self._enumerate_processes(machine_config, include_files=include_files)
            
            # Hidden files
            if include_hidden:
                result.hidden_files = self._find_hidden_files(machine_config)
            
            # Safe mode paths
            result.safe_mode_paths = self._check_safe_mode_paths(machine_config)
            
        except Exception as e:
            result.errors.append(f"Scan error: {str(e)}")
        
        return result
    
    def _get_system_info(self, machine_config) -> Dict[str, Any]:
        """Collect system information"""
        info = {
            'platform': platform.platform(),
            'system': platform.system(),
            'release': platform.release(),
            'version': platform.version(),
            'machine': platform.machine(),
            'processor': platform.processor(),
            'python_version': platform.python_version(),
            'hostname': platform.node(),
            'cpu_count': psutil.cpu_count(),
            'cpu_freq': psutil.cpu_freq()._asdict() if psutil.cpu_freq() else {},
            'memory': psutil.virtual_memory()._asdict(),
            'swap': psutil.swap_memory()._asdict(),
            'disk_usage': {},
            'network_interfaces': {},
            'boot_time': psutil.boot_time(),
        }
        
        # Disk usage
        for part in psutil.disk_partitions(all=True):
            try:
                usage = psutil.disk_usage(part.mountpoint)
                info['disk_usage'][part.mountpoint] = {
                    'total': usage.total,
                    'used': usage.used,
                    'free': usage.free,
                    'percent': usage.percent,
                    'fstype': part.fstype,
                }
            except Exception:
                pass
        
        # Network interfaces
        for name, addrs in psutil.net_if_addrs().items():
            info['network_interfaces'][name] = [
                {'family': str(addr.family), 'address': addr.address, 'netmask': addr.netmask}
                for addr in addrs
            ]
        
        return info
    
    # ---- port-first scanning -------------------------------------------------
    # The cheap half is enumerating listeners (one netstat/ss pass). The
    # expensive half is resolving a pid to a process name -- tasklist on
    # Windows, `ss -p` on Linux -- so it runs only for ports the caller
    # selected, never for the whole listing.

    def list_ports(self, machine_config) -> Dict[str, Any]:
        """Every listener on the target, port-first: pids are NOT resolved."""
        rows, _pid_by_port, note = self._listeners_for(machine_config, with_pid=False)
        return self._port_payload(machine_config, rows, [], note, pid_resolved=False)

    def select_pids(self, machine_config, ports) -> Dict[str, Any]:
        """Resolve pid + process name for the selected ports only.

        Multi-select: `ports` may be '80,8788,8091', a list, or a range.
        A selected port that is not listening comes back as state=closed
        with a note instead of being silently dropped.
        """
        selected = parse_port_selection(ports)
        if not selected:
            return self.list_ports(machine_config)
        rows, pid_by_port, note = self._listeners_for(machine_config, with_pid=True)
        by_port: Dict[int, PortInfo] = {}
        for row in rows:
            by_port.setdefault(row.port, row)
        names: Dict[int, str] = {}
        if _mt(self.machine_type) == 'windows' and pid_by_port:
            wanted = {pid_by_port[p] for p in selected if p in pid_by_port}
            names = self._tasklist_names(wanted)
        out: List[PortInfo] = []
        for port in selected:
            row = by_port.get(port)
            if row is None:
                # An unreachable side is not the same as a closed port: say
                # which one it is instead of calling an unmeasured port dead.
                out.append(PortInfo(port=port, protocol='tcp',
                                    state='unreachable' if note else 'closed',
                                    pid_resolved=True,
                                    note=note or 'not listening'))
                continue
            pid = row.process_id or pid_by_port.get(port, 0)
            # pid 0 means "owner not visible" (ss -p hides other users'
            # processes), never a real owner: tasklist calls pid 0 the
            # System Idle Process, and mapping a hidden redis to that was
            # a false attribution measured live on port 6379.
            proc = row.process_name or (names.get(pid, '') if pid else '')
            out.append(PortInfo(
                port=port, protocol=row.protocol, state=row.state,
                service=row.service, address=row.address,
                process_id=pid, process_name=proc, pid_resolved=True,
                note='' if pid else 'owner pid not visible to this user'))
        return self._port_payload(machine_config, out, selected, note, pid_resolved=True)

    def scan_ports(self, machine_config) -> List[Dict[str, Any]]:
        """Backward-compatible list shape for older callers.

        Port-first now: every listener is returned but process_id stays 0
        unless the caller used select_pids() with an explicit selection.
        """
        return self.list_ports(machine_config)['ports']

    def _service_name(self, machine_config, port: int) -> str:
        """Cheap name for a port: the machine's own map first, then the table.

        No probing and no pid lookup -- this only labels a port that is
        already in the listener table.
        """
        lp = getattr(machine_config, 'localhost_ports', None) or {}
        for name, value in lp.items():
            try:
                if int(value) == port:
                    return str(name)
            except (TypeError, ValueError):
                continue
        known = self.KNOWN_SERVICES.get(port)
        return known[1] if known else ''

    def _port_payload(self, machine_config, rows, selected, note,
                      pid_resolved: bool) -> Dict[str, Any]:
        from dataclasses import asdict
        for row in rows:
            if not row.service:
                row.service = self._service_name(machine_config, row.port)
        return {
            'ok': not note,
            'machine_id': getattr(machine_config, 'machine_id', ''),
            'machine_type': _mt(getattr(machine_config, 'machine_type', '')),
            'hostname': getattr(machine_config, 'hostname', ''),
            'ip_address': getattr(machine_config, 'ip_address', ''),
            'reachable': not note,
            'pid_resolved': pid_resolved,
            'selected': list(selected or []),
            'count': len(rows),
            'ports': [asdict(r) for r in rows],
            'note': note,
            'scanned_at': datetime.utcnow().isoformat() + 'Z',
        }

    def _listeners_for(self, machine_config, with_pid: bool):
        """Dispatch to the right OS reader. Returns (rows, pid_by_port, note)."""
        here = _mt(self.machine_type)
        target = _mt(getattr(machine_config, 'machine_type', ''))
        if here == 'windows':
            if target in ('linux', 'mint', 'wsl'):
                if target == 'wsl':
                    return self._wsl_listeners(with_pid)
                return self._ssh_linux_listeners(machine_config, with_pid)
            return self._windows_listeners(with_pid)
        if target in ('linux', 'mint', 'wsl', ''):
            return self._linux_listeners(with_pid)
        return [], {}, 'cannot scan %s from %s' % (target or '?', here)

    def _scan_ports(self, machine_config) -> List[PortInfo]:
        """Internal list used by scan(): port-first, pids not resolved."""
        rows, _pid_by_port, _note = self._listeners_for(machine_config, with_pid=False)
        return rows
    
    # ---- OS readers ----------------------------------------------------------
    # Each returns (rows, pid_by_port, note). pid_by_port is always filled
    # because the OS table already carries it, but a row's process_id is only
    # exposed when with_pid is True -- that is what keeps a listing cheap.

    def _windows_listeners(self, with_pid: bool):
        rows: List[PortInfo] = []
        pid_by_port: Dict[int, int] = {}
        try:
            result = subprocess.run(['netstat', '-ano', '-p', 'tcp'],
                                    capture_output=True, text=True, timeout=15,
                                    encoding='utf-8', errors='replace')
        except Exception as exc:
            return rows, pid_by_port, 'netstat failed: %s' % str(exc)[:160]
        for line in (result.stdout or '').splitlines():
            parts = line.split()
            if len(parts) < 5 or parts[0].upper() not in ('TCP', 'TCPV6'):
                continue
            if parts[3].upper() != 'LISTENING':
                continue
            local = parts[1]
            cut = local.rfind(':')
            if cut < 0:
                continue
            try:
                port = int(local[cut + 1:])
            except ValueError:
                continue
            if port in pid_by_port:
                continue
            try:
                pid = int(parts[-1])
            except ValueError:
                pid = 0
            pid_by_port[port] = pid
            rows.append(PortInfo(port=port, protocol='tcp', state='listening',
                                 address=local[:cut],
                                 process_id=pid if with_pid else 0,
                                 pid_resolved=with_pid))
        if not rows:
            return rows, pid_by_port, 'netstat produced no LISTENING rows'
        return rows, pid_by_port, ''

    def _tasklist_names(self, pids) -> Dict[int, str]:
        """pid -> process name, one tasklist call for the whole selection."""
        names: Dict[int, str] = {}
        if not pids:
            return names
        try:
            result = subprocess.run(['tasklist', '/fo', 'csv', '/nh'],
                                    capture_output=True, text=True, timeout=15,
                                    encoding='utf-8', errors='replace')
        except Exception:
            return names
        for line in (result.stdout or '').splitlines():
            parts = [x.strip('"') for x in line.split('","')]
            if len(parts) >= 2 and parts[1].isdigit():
                pid = int(parts[1])
                if pid in pids:
                    names[pid] = parts[0].replace('.exe', '')
        return names

    def _linux_listeners(self, with_pid: bool):
        try:
            result = subprocess.run(['ss', '-ltnp' if with_pid else '-ltn'],
                                    capture_output=True, text=True, timeout=10,
                                    encoding='utf-8', errors='replace')
        except Exception as exc:
            return [], {}, 'ss failed: %s' % str(exc)[:160]
        return self._parse_ss_output(result.stdout, with_pid)

    def _parse_ss_output(self, text: str, with_pid: bool):
        """Parse `ss -ltn[p]` on Linux/WSL into port-first rows."""
        rows: List[PortInfo] = []
        pid_by_port: Dict[int, int] = {}
        for line in (text or '').replace('\x00', '').splitlines():
            parts = line.split()
            if len(parts) < 4 or parts[0].upper() != 'LISTEN':
                continue
            local = parts[3]
            cut = local.rfind(':')
            if cut < 0:
                continue
            try:
                port = int(local[cut + 1:])
            except ValueError:
                continue
            if port in pid_by_port:
                continue
            pid, name = 0, ''
            if with_pid:
                m = re.search(r'pid=(\d+)', line)
                if m:
                    pid = int(m.group(1))
                nm = re.search(r'\(\("([^"]+)"', line)
                if nm:
                    name = nm.group(1)
            pid_by_port[port] = pid
            rows.append(PortInfo(port=port, protocol='tcp',
                                 state='listening', address=local[:cut],
                                 process_id=pid if with_pid else 0,
                                 process_name=name, pid_resolved=with_pid))
        if not rows:
            return rows, pid_by_port, 'ss produced no LISTENING rows'
        return rows, pid_by_port, ''

    def _wsl_distro(self) -> str:
        return os.environ.get('WSL_DISTRO', 'Ubuntu-26.04')

    def _wsl_listeners(self, with_pid: bool):
        distro = self._wsl_distro()
        cmd = ['wsl', '-d', distro, '-e', 'bash', '-lc',
               'ss -ltnp' if with_pid else 'ss -ltn']
        try:
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=25,
                                    encoding='utf-8', errors='replace')
        except Exception as exc:
            return [], {}, 'wsl %s failed: %s' % (distro, str(exc)[:160])
        out = (result.stdout or '').replace('\x00', '')
        err = (result.stderr or '').replace('\x00', '').strip()
        if result.returncode != 0 or not out.strip():
            reason = err.splitlines()[-1] if err else 'no output'
            return [], {}, 'wsl %s: %s' % (distro, reason[:160])
        return self._parse_ss_output(out, with_pid)

    def _ssh_target(self, machine_config):
        host = str(getattr(machine_config, 'ip_address', '') or '')
        user = str(getattr(machine_config, 'username', '') or '')
        if not host or host in ('127.0.0.1', 'localhost'):
            return None
        return (user + '@' + host) if user and user != 'unknown' else host

    def _ssh_linux_listeners(self, machine_config, with_pid: bool):
        """Reach a remote Linux/Mint box over ssh, fully offline-safe.

        BatchMode=yes means it never prompts: with no key it fails fast and
        the caller gets reachable=false + the ssh reason instead of a hang.
        """
        target = self._ssh_target(machine_config)
        if not target:
            return [], {}, 'no ssh target in machine config'
        key = os.environ.get('MINT_SSH_KEY') or os.environ.get('LINUX_SSH_KEY') or ''
        if not key:
            # Measured default on this box: this key authenticates mint@
            # (192.168.108.131, 2026-12-13). A path is not a secret; the key
            # itself stays in .ssh and is never copied into the project.
            cand = os.path.join(os.path.expanduser('~'), '.ssh', 'id_ed25519_mint')
            if os.path.exists(cand):
                key = cand
        cmd = ['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8',
               '-o', 'StrictHostKeyChecking=no']
        if key:
            cmd += ['-i', key]
        cmd += [target, 'ss -ltnp' if with_pid else 'ss -ltn']
        try:
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=25,
                                    encoding='utf-8', errors='replace')
        except Exception as exc:
            return [], {}, 'ssh %s failed: %s' % (target, str(exc)[:160])
        if result.returncode != 0:
            err = (result.stderr or '').strip().splitlines()
            return [], {}, 'ssh %s: %s' % (target, err[-1] if err else 'exit %d' % result.returncode)
        return self._parse_ss_output(result.stdout, with_pid)
    
    # Static fallback map. Ports this box actually uses (postgres 5433 not
    # 5432, opencode gateway on 4097 when 4096 is held by an orphan socket)
    # come from machine_config.localhost_ports, merged in below.
    KNOWN_SERVICES: Dict[int, tuple] = {
        80: ('http', 'HTTP Web Server'),
        443: ('https', 'HTTPS Web Server'),
        22: ('ssh', 'SSH'),
        25: ('smtp', 'SMTP (portal mail gateway)'),
        3389: ('rdp', 'Remote Desktop'),
        5432: ('postgresql', 'PostgreSQL'),
        5433: ('postgresql', 'PostgreSQL (WSL)'),
        3306: ('mysql', 'MySQL'),
        6379: ('redis', 'Redis'),
        27017: ('mongodb', 'MongoDB'),
        2121: ('ftp', 'FTP control'),
        2122: ('ftp', 'FTP passive'),
        2123: ('ftp', 'FTP TLS'),
        2124: ('ftp', 'FTP data'),
        4196: ('portal-relay', 'Portal proxy relay'),
        8000: ('control-panel', 'Airflow control panel'),
        8080: ('http-alt', 'Alternate HTTP (Mint front door)'),
        8081: ('http-proxy', 'HTTP Proxy'),
        8082: ('wsl-forward', 'WSL localhost forward'),
        8085: ('mint-service', 'Mint service :8085'),
        8090: ('portal-proxy', 'Portal proxy :8090'),
        8091: ('airflow', 'Airflow API'),
        8092: ('localsync', 'LocalSync'),
        8095: ('code-relay', 'Code server relay'),
        8096: ('public-bridge', 'Public bridge (allowlist)'),
        8097: ('screensys', 'Screensys (eyes/hands)'),
        8098: ('vscode0', 'VSCODE0 localhost UI'),
        8099: ('mint-service', 'Mint service :8099'),
        4095: ('opencode', 'OpenCode Gateway (alt)'),
        4096: ('opencode', 'OpenCode Gateway'),
        4097: ('opencode', 'OpenCode Gateway (alt)'),
        4098: ('opencode', 'OpenCode Gateway (alt)'),
        4099: ('opencode', 'OpenCode Gateway (alt)'),
        8180: ('llama-cpp', 'Llama.cpp Server'),
        8181: ('llama-cpp', 'Llama.cpp Server :8181'),
        8191: ('thiscode', 'ThisCode API'),
        8192: ('synthetix', 'Synthetix API'),
        8193: ('duo-http', 'Duo HTTP (MCP bridge)'),
        8194: ('duo-extra', 'Duo extra service'),
        8443: ('https', 'HTTPS localhtml (Mint)'),
        8788: ('whatisthis', 'WhatIsThis Assistant'),
        8793: ('airflow-logs', 'Airflow serve-logs'),
        8794: ('airflow-logs', 'Airflow serve-logs'),
        8022: ('mode-chat', 'Mode Chat'),
        5000: ('infinity-api', 'Infinity API'),
        11434: ('ollama', 'Ollama'),
    }

    def _detect_services(self, machine_config, ports: List[PortInfo],
                         timeout: float = 0.6) -> List[ServiceInfo]:
        """Detect services running on open ports.

        Measured on this host: sequential banner grabbing took 281.7s for 472
        ports. Two changes fix it:
          - only LISTENING ports are candidates (established/closed entries are
            client sockets, grabbing them costs a timeout and finds nothing)
          - unknown ports are probed in parallel with a short timeout.
        Known-port matches cost nothing and are resolved first.
        """
        candidates = [p for p in ports
                      if p.state in ('open', 'listening')
                      and p.protocol in ('tcp', 'tcp4', 'tcp6', '')]
        # de-dup by (port, protocol) — netstat returns duplicates
        seen = set()
        uniq = []
        for p in candidates:
            k = (p.port, p.protocol)
            if k in seen:
                continue
            seen.add(k)
            uniq.append(p)

        services: List[ServiceInfo] = []
        unknown: List[PortInfo] = []
        # Ports declared in the machine config carry their own names —
        # this is how this box's postgres (5433) and gateway (4097) get named
        # even though they are not the "standard" port numbers.
        config_names: Dict[str, str] = {}
        try:
            lp = getattr(machine_config, 'localhost_ports', None) or {}
            config_names = {str(k): str(v) for k, v in
                            ({v: k for k, v in lp.items()}).items()}
        except Exception:
            config_names = {}

        for p in uniq:
            svc = self._identify_service(p, probe=False, config_names=config_names)
            if svc and svc.confidence >= 0.9:
                services.append(svc)
            else:
                unknown.append(p)

        if unknown and len(unknown) <= 64:
            with ThreadPoolExecutor(max_workers=min(32, len(unknown))) as pool:
                futs = {pool.submit(self._grab_banner, '127.0.0.1', p.port, timeout): p
                        for p in unknown}
                for fut in as_completed(futs):
                    p = futs[fut]
                    try:
                        banner = fut.result()
                    except Exception:
                        banner = ''
                    if banner:
                        services.append(ServiceInfo(
                            name='unknown',
                            port=p.port,
                            protocol=p.protocol,
                            banner=banner[:200],
                            confidence=0.3,
                        ))
        return services

    def _identify_service(self, port_info: PortInfo, probe: bool = True,
                          config_names: Dict[str, str] = None) -> Optional[ServiceInfo]:
        """Identify service from port info.

        Lookup order: name declared in the machine config's localhost_ports,
        then the static KNOWN_SERVICES table, then (if probe=True) a banner.
        probe=False means the caller only wants cheap, certain answers.
        """
        if not config_names:
            config_names = {}
        known = dict(self.KNOWN_SERVICES)

        cfg_name = config_names.get(str(port_info.port)) or config_names.get(port_info.port)
        if cfg_name:
            known[port_info.port] = (cfg_name, cfg_name.replace('_', ' ').title())

        if port_info.port in known:
            proto, name = known[port_info.port]
            return ServiceInfo(
                name=name,
                port=port_info.port,
                protocol=port_info.protocol,
                version=port_info.version,
                confidence=0.9,
            )

        # Try banner grabbing for unknown ports
        if not probe:
            return None
        banner = self._grab_banner('127.0.0.1', port_info.port)
        if banner:
            return ServiceInfo(
                name='unknown',
                port=port_info.port,
                protocol=port_info.protocol,
                banner=banner[:200],
                confidence=0.3,
            )

        return None
    
    def _grab_banner(self, host: str, port: int, timeout: float = 0.6) -> str:
        """Grab service banner. Short timeout: probes run in parallel and a
        silent port must not stall the whole scan."""
        sock = None
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            sock.settimeout(timeout)
            sock.connect((host, port))
            try:
                sock.send(b'\r\n')
            except Exception:
                pass
            banner = sock.recv(1024).decode('utf-8', errors='ignore')
            return banner.strip()
        except Exception:
            return ""
        finally:
            if sock:
                try:
                    sock.close()
                except Exception:
                    pass
    
    def _enumerate_processes(self, machine_config, include_files: bool = False) -> List[ProcessInfo]:
        """Enumerate running processes.

        Performance notes (measured on this host: 447 procs, 84.8s -> ~2s):
        - connections are fetched ONCE via psutil.net_connections() and mapped
          by pid; calling proc.connections() per process is the killer.
        - open_files() is only run when include_files=True (deep scans), since
          it opens every handle of every process.
        - process_iter(..., ad_value=None) avoids raising on denied processes.
        """
        processes = []

        # One-shot connection table: pid -> [connections]
        conn_map: Dict[int, List[Dict]] = {}
        try:
            for c in psutil.net_connections(kind='inet'):
                if not c.pid:
                    continue
                conn_map.setdefault(c.pid, []).append({
                    'fd': c.fd,
                    'family': str(c.family),
                    'type': str(c.type),
                    'laddr': f"{c.laddr.ip}:{c.laddr.port}" if c.laddr else None,
                    'raddr': f"{c.raddr.ip}:{c.raddr.port}" if c.raddr else None,
                    'status': c.status,
                })
        except Exception:
            pass

        attrs = ['pid', 'name', 'exe', 'cmdline', 'username',
                 'memory_info', 'status', 'create_time']
        try:
            for proc in psutil.process_iter(attrs, ad_value=None):
                try:
                    with proc.oneshot():
                        info = proc.info
                        try:
                            cpu = proc.cpu_percent(interval=None)
                        except Exception:
                            cpu = 0.0
                        open_files = []
                        if include_files:
                            try:
                                open_files = [f.path for f in proc.open_files()][:50]
                            except Exception:
                                pass
                        mem = info.get('memory_info')
                        processes.append(ProcessInfo(
                            pid=info['pid'],
                            name=info['name'] or '',
                            exe=info['exe'] or '',
                            cmdline=info['cmdline'] or [],
                            username=info['username'] or '',
                            cpu_percent=cpu or 0.0,
                            memory_mb=(mem.rss / 1024 / 1024) if mem else 0.0,
                            status=info['status'] or '',
                            create_time=info['create_time'] or 0.0,
                            connections=conn_map.get(info['pid'], []),
                            open_files=open_files,
                        ))
                except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                    continue
        except Exception:
            pass

        return processes
    
    def _find_hidden_files(self, machine_config) -> List[str]:
        """Find hidden files and directories"""
        hidden = []
        
        if _mt(machine_config.machine_type) == "windows":
            hidden_dirs = machine_config.hidden_dirs
        else:
            hidden_dirs = machine_config.hidden_dirs
        
        for hidden_dir in hidden_dirs:
            try:
                path = Path(hidden_dir)
                if path.exists():
                    for item in path.rglob('*'):
                        if item.name.startswith('.') or self._is_hidden_windows(item):
                            hidden.append(str(item))
            except Exception:
                pass
        
        return hidden[:1000]  # Limit results
    
    def _is_hidden_windows(self, path: Path) -> bool:
        """Check if file is hidden on Windows"""
        try:
            import ctypes
            attrs = ctypes.windll.kernel32.GetFileAttributesW(str(path))
            return attrs & 0x2 != 0  # FILE_ATTRIBUTE_HIDDEN
        except Exception:
            return False
    
    def _check_safe_mode_paths(self, machine_config) -> List[str]:
        """Check safe mode / system paths"""
        accessible = []
        
        for safe_path in machine_config.safe_mode_paths:
            try:
                path = Path(safe_path)
                if path.exists():
                    # Try to read
                    if path.is_dir():
                        list(path.iterdir())
                    else:
                        path.read_text()
                    accessible.append(str(path))
            except Exception:
                pass
        
        return accessible
    
    # File operations
    def read_file(self, machine_config, file_path: str) -> Dict[str, Any]:
        """Read file from machine"""
        try:
            path = Path(file_path)
            if not path.exists():
                return {'error': 'File not found'}
            
            # Check if binary
            try:
                content = path.read_text(encoding='utf-8')
                is_binary = False
            except UnicodeDecodeError:
                content = path.read_bytes().hex()
                is_binary = True
            
            stat = path.stat()
            return {
                'path': str(path),
                'content': content,
                'is_binary': is_binary,
                'size': stat.st_size,
                'modified': datetime.fromtimestamp(stat.st_mtime).isoformat(),
                'permissions': oct(stat.st_mode)[-3:],
            }
        except Exception as e:
            return {'error': str(e)}
    
    def write_file(self, machine_config, file_path: str, content: str) -> bool:
        """Write file to machine"""
        try:
            path = Path(file_path)
            path.parent.mkdir(parents=True, exist_ok=True)
            
            # Detect if content is hex (binary)
            if all(c in '0123456789abcdefABCDEF' for c in content) and len(content) % 2 == 0:
                path.write_bytes(bytes.fromhex(content))
            else:
                path.write_text(content, encoding='utf-8')
            return True
        except Exception:
            return False
    
    def list_files(self, machine_config, dir_path: str, include_hidden: bool = True) -> List[Dict]:
        """List files in directory"""
        files = []
        try:
            path = Path(dir_path)
            if not path.exists() or not path.is_dir():
                return files
            
            for item in path.iterdir():
                if not include_hidden and item.name.startswith('.'):
                    continue
                if not include_hidden and self._is_hidden_windows(item):
                    continue
                
                stat = item.stat()
                files.append({
                    'name': item.name,
                    'path': str(item),
                    'is_dir': item.is_dir(),
                    'size': stat.st_size if item.is_file() else 0,
                    'modified': datetime.fromtimestamp(stat.st_mtime).isoformat(),
                    'permissions': oct(stat.st_mode)[-3:],
                })
        except Exception:
            pass
        
        return files
    
    # Command execution
    def execute(self, machine_config, command: str, shell: str = 'auto') -> Dict[str, Any]:
        """Execute command on machine"""
        if shell == 'auto':
            if _mt(machine_config.machine_type) == "windows":
                shell = 'powershell'
            else:
                shell = 'bash'
        
        try:
            if shell == 'powershell':
                cmd = ['powershell', '-NoProfile', '-Command', command]
            elif shell == 'cmd':
                cmd = ['cmd', '/c', command]
            elif shell == 'bash':
                cmd = ['bash', '-c', command]
            else:
                # An unknown shell used to fall through to a bare string, run
                # through whatever the OS resolved, and then report the
                # requested name back. A caller asking for 'zsh' on a machine
                # with no zsh got exit_code 0 and a shell field claiming zsh
                # had run it -- a false success, which is worse than a
                # failure because nothing downstream would ever retry.
                return {
                    'error': 'Unsupported shell %r - use auto, powershell, cmd or bash'
                             % shell,
                    'exit_code': -1,
                    'shell': shell,
                    'command': command,
                }
            
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=60,
                encoding='utf-8',
                errors='replace'
            )
            
            return {
                'exit_code': result.returncode,
                'stdout': result.stdout,
                'stderr': result.stderr,
                'command': command,
                'shell': shell,
            }
        except subprocess.TimeoutExpired:
            return {'error': 'Command timed out', 'exit_code': -1}
        except Exception as e:
            return {'error': str(e), 'exit_code': -1}
    
    def run_script(self, machine_config, script_path: str, args: List[str] = None) -> Dict[str, Any]:
        """Run script file"""
        path = Path(script_path)
        if not path.exists():
            return {'error': 'Script not found'}
        
        if path.suffix == '.ps1':
            cmd = ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(path)]
        elif path.suffix in ('.sh', '.bash'):
            cmd = ['bash', str(path)]
        elif path.suffix == '.py':
            cmd = ['python', str(path)]
        else:
            return {'error': f'Unsupported script type: {path.suffix}'}
        
        if args:
            cmd.extend(args)
        
        try:
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
            return {
                'exit_code': result.returncode,
                'stdout': result.stdout,
                'stderr': result.stderr,
            }
        except Exception as e:
            return {'error': str(e)}


def create_scanner(config) -> SynthetixScanner:
    """Factory function"""
    return SynthetixScanner(config)