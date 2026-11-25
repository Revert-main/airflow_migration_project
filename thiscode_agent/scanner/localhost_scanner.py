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
    state: str  # open, closed, filtered
    service: str = ""
    version: str = ""
    process_id: int = 0
    process_name: str = ""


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
    
    def scan_ports(self, machine_config) -> List[Dict[str, Any]]:
        """Public port scan for API callers

        GET /scan/ports/{machine_id} called scanner.scan_ports(), which
        only ever existed as the private _scan_ports() returning PortInfo
        dataclasses -- AttributeError first, then a 500. Serialization
        matches the ScanResult path in core/agent.py (_scan_to_dict uses
        asdict) so the response is JSON-safe rather than a dataclass.
        """
        from dataclasses import asdict
        return [asdict(p) for p in self._scan_ports(machine_config)]

    def _scan_ports(self, machine_config) -> List[PortInfo]:
        """Scan ports on target machine"""
        ports = []
        target_ports = machine_config.localhost_ports
        
        if _mt(self.machine_type) == 'windows' and _mt(machine_config.machine_type) == 'windows':
            # Local Windows scan
            ports = self._scan_windows_ports(target_ports)
        elif _mt(self.machine_type) in ('linux', 'wsl', 'mint') and \
                _mt(machine_config.machine_type) in ('linux', 'wsl', 'mint'):
            # Local Linux scan
            ports = self._scan_linux_ports(target_ports)
        else:
            # Remote scan via SSH/WinRM
            ports = self._scan_remote_ports(machine_config, target_ports)
        
        return ports
    
    def _scan_windows_ports(self, target_ports: Dict[str, int]) -> List[PortInfo]:
        """Scan ports on Windows"""
        ports = []
        
        # Use netstat for Windows
        try:
            result = subprocess.run(['netstat', '-ano'], capture_output=True, text=True, timeout=10)
            lines = result.stdout.split('\n')
            
            for line in lines:
                if 'TCP' in line or 'UDP' in line:
                    parts = line.split()
                    if len(parts) >= 5:
                        proto = parts[0]
                        local_addr = parts[1]
                        state = parts[3] if proto == 'TCP' else 'LISTENING'
                        pid = int(parts[-1]) if parts[-1].isdigit() else 0
                        
                        # Parse port
                        if ':' in local_addr:
                            port = int(local_addr.split(':')[-1])
                            
                            # Check if in target ports
                            service_name = ''
                            for name, p in target_ports.items():
                                if p == port:
                                    service_name = name
                                    break
                            
                            # Get process name
                            proc_name = ''
                            if pid > 0:
                                try:
                                    proc = psutil.Process(pid)
                                    proc_name = proc.name()
                                except Exception:
                                    pass
                            
                            ports.append(PortInfo(
                                port=port,
                                protocol=proto.lower(),
                                state=state.lower(),
                                service=service_name,
                                process_id=pid,
                                process_name=proc_name,
                            ))
        except Exception as e:
            pass
        
        return ports
    
    def _scan_linux_ports(self, target_ports: Dict[str, int]) -> List[PortInfo]:
        """Scan ports on Linux"""
        ports = []
        
        try:
            # Use ss command
            result = subprocess.run(['ss', '-tulpn'], capture_output=True, text=True, timeout=10)
            lines = result.stdout.split('\n')
            
            for line in lines[1:]:  # Skip header
                parts = line.split()
                if len(parts) >= 5:
                    proto = parts[0]
                    local_addr = parts[4]
                    state = parts[1]
                    
                    # Parse port
                    if ':' in local_addr:
                        port = int(local_addr.split(':')[-1])
                        
                        # Extract PID
                        pid = 0
                        proc_name = ''
                        if 'pid=' in line:
                            try:
                                pid_part = line.split('pid=')[1].split(',')[0]
                                pid = int(pid_part)
                                try:
                                    proc = psutil.Process(pid)
                                    proc_name = proc.name()
                                except Exception:
                                    pass
                            except Exception:
                                pass
                        
                        service_name = ''
                        for name, p in target_ports.items():
                            if p == port:
                                service_name = name
                                break
                        
                        ports.append(PortInfo(
                            port=port,
                            protocol=proto.lower(),
                            state=state.lower(),
                            service=service_name,
                            process_id=pid,
                            process_name=proc_name,
                        ))
        except Exception as e:
            pass
        
        return ports
    
    def _scan_remote_ports(self, machine_config, target_ports: Dict[str, int]) -> List[PortInfo]:
        """Scan ports on remote machine via SSH/WinRM"""
        ports = []
        
        # This would use SSH for Linux or WinRM for Windows
        # For now, return empty
        return ports
    
    # Static fallback map. Ports this box actually uses (postgres 5433 not
    # 5432, opencode gateway on 4097 when 4096 is held by an orphan socket)
    # come from machine_config.localhost_ports, merged in below.
    KNOWN_SERVICES: Dict[int, tuple] = {
        80: ('http', 'HTTP Web Server'),
        443: ('https', 'HTTPS Web Server'),
        22: ('ssh', 'SSH'),
        3389: ('rdp', 'Remote Desktop'),
        5432: ('postgresql', 'PostgreSQL'),
        5433: ('postgresql', 'PostgreSQL (WSL)'),
        3306: ('mysql', 'MySQL'),
        6379: ('redis', 'Redis'),
        27017: ('mongodb', 'MongoDB'),
        8080: ('http-alt', 'Alternate HTTP'),
        8081: ('http-proxy', 'HTTP Proxy'),
        8091: ('airflow', 'Airflow API'),
        4096: ('opencode', 'OpenCode Gateway'),
        4097: ('opencode', 'OpenCode Gateway (alt)'),
        8180: ('llama-cpp', 'Llama.cpp Server'),
        8191: ('thiscode', 'ThisCode API'),
        8192: ('synthetix', 'Synthetix API'),
        8788: ('whatisthis', 'WhatIsThis Assistant'),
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