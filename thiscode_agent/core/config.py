"""
SynthetixConfig — Central configuration management
===================================================

Manages all configuration for the Synthetix agent system.
Supports Windows and Linux (Mint/WSL) paths.
Integrates with Part 1's tools_memory system.
"""

import os
import json
import platform
from pathlib import Path
from typing import Dict, Any, Optional, List
from dataclasses import dataclass, field, asdict
from enum import Enum


# --- relocatable roots ---------------------------------------------------
# opencode keeps config, data, state and cache in four separate roots and
# lets the environment move each one independently (XDG_CONFIG_HOME,
# XDG_DATA_HOME, XDG_STATE_HOME, XDG_CACHE_HOME, plus per-artifact
# overrides such as OPENCODE_DB). Synthetix copies that shape so a data
# home can sit on another drive without editing code:
#   SYNTHETIX_* wins, XDG_* is the portable fallback, built-in is last.

def _first_env(*names: str) -> Optional[str]:
    for _n in names:
        _v = os.environ.get(_n)
        if _v:
            return _v
    return None


def _deep_merge(base: Dict[str, Any], overlay: Dict[str, Any]) -> Dict[str, Any]:
    """Merge overlay into base recursively, returning a new dict.

    An overlay that replaces a whole top-level section would silently drop
    that section's other keys (setting memory.selected_tier would wipe
    memory.max_hot_mb), so partial overlays must merge at every level.
    """
    out = dict(base)
    for k, v in overlay.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def resolve_config_home(is_windows: bool) -> Path:
    """Root holding config.json -- opencode's XDG_CONFIG_HOME role."""
    v = _first_env('SYNTHETIX_CONFIG_HOME', 'XDG_CONFIG_HOME')
    if v:
        return Path(v) / 'synthetix'
    if is_windows:
        return Path(os.environ.get('APPDATA', '')) / 'Synthetix'
    return Path.home() / '.config' / 'synthetix'


def resolve_data_home(is_windows: bool) -> Optional[Path]:
    """Root holding memory/state -- opencode's XDG_DATA_HOME role."""
    v = _first_env('SYNTHETIX_DATA_HOME', 'XDG_DATA_HOME')
    if v:
        return Path(v) / 'synthetix'
    return None


def read_api_key_file(path) -> str:
    """The key setup/scripts/api_keygen.py wrote, or ''.

    The generator is a separate program by design, so its output has to be
    picked up here. Nothing did: the gate read security.api_key, the
    installer wrote config/api_key.json, and no code joined the two, so the
    key existed on disk while every request -- authenticated or not -- was
    let through. A keygen that locks nothing looks exactly like a keygen
    that works.
    """
    try:
        data = json.loads(Path(path).read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return ''
    key = data.get('api_key') if isinstance(data, dict) else None
    return key if isinstance(key, str) and key else ''


def resolve_api_key_file(is_windows: bool) -> Optional[Path]:
    """Candidates in order: explicit, install root, config home."""
    candidates = []
    explicit = _first_env('SYNTHETIX_KEY_FILE')
    if explicit:
        candidates.append(Path(explicit))
    # This file is <install root>/thiscode_agent/core/config.py, and the
    # installer writes <install root>/config/api_key.json.
    pkg = Path(__file__).resolve().parent.parent
    candidates.append(pkg.parent / 'config' / 'api_key.json')
    candidates.append(pkg / 'config' / 'api_key.json')
    candidates.append(resolve_config_home(is_windows) / 'api_key.json')
    for cand in candidates:
        if cand.is_file():
            return cand
    return None


class MachineType(Enum):
    WINDOWS = "windows"
    LINUX = "linux"
    WSL = "wsl"
    MINT = "mint"


class MemoryTier(Enum):
    HOT = "hot"          # RAM - immediate access
    WARM = "warm"        # SSD - fast access  
    COLD = "cold"        # HDD/Network - persistent
    ARCHIVE = "archive"  # Compressed/encrypted - long term


@dataclass
class MachineConfig:
    """Configuration for a specific machine"""
    machine_id: str
    machine_type: MachineType
    hostname: str
    ip_address: str
    username: str
    home_dir: str
    temp_dirs: List[str]
    hidden_dirs: List[str]
    safe_mode_paths: List[str]
    part1_root: str
    part2_root: str
    memory_root: str
    api_keys_path: str
    opencode_config_path: str
    thiscode_config_path: str
    chocolate_server_path: str
    airflow_dags_path: str
    localhost_ports: Dict[str, int]
    is_primary: bool = False


@dataclass
class ModelConfig:
    """Model configuration"""
    model_id: str
    provider: str
    name: str
    endpoint: str
    api_key_env: str
    context_window: int
    max_output: int
    supports_tools: bool
    supports_vision: bool
    supports_audio: bool
    tier: str  # free, paid, local
    capabilities: List[str]
    enabled: bool = True
    priority: int = 0


@dataclass
class SkillConfig:
    """Skill configuration"""
    skill_id: str
    name: str
    version: str
    source: str  # git, local, registry
    entry_point: str
    dependencies: List[str]
    permissions: List[str]
    enabled: bool = True
    auto_update: bool = True


@dataclass
class CertificationConfig:
    """Certification configuration"""
    cert_id: str
    target_type: str  # program, file, tool, skill, model
    target_id: str
    level: str  # bronze, silver, gold, platinum
    criteria: Dict[str, Any]
    issued_at: str
    expires_at: Optional[str]
    signature: str


class SynthetixConfig:
    """Main configuration manager"""
    
    def __init__(self, config_path: Optional[str] = None):
        self.platform = platform.system().lower()
        self.is_windows = self.platform == 'windows'
        self.is_linux = self.platform == 'linux'
        
        # Determine config path
        if config_path:
            self.config_path = Path(config_path)
        else:
            self.config_path = resolve_config_home(self.is_windows) / 'config.json'
        
        self.config_path.parent.mkdir(parents=True, exist_ok=True)
        
        # Load or create default config
        self._config = self._load_config()
        
        # Detect machines
        self.machines = self._detect_machines()
        self.primary_machine = self._get_primary_machine()
        
        # Memory tiers
        self.memory_tiers = self._setup_memory_tiers()
        
    def _load_config(self) -> Dict[str, Any]:
        """Load configuration from file"""
        cfg = None
        if self.config_path.exists():
            try:
                with open(self.config_path, 'r', encoding='utf-8') as f:
                    cfg = json.load(f)
            except Exception:
                cfg = None
        if not isinstance(cfg, dict):
            cfg = self._default_config()

        # SYNTHETIX_CONFIG_CONTENT is the analogue of opencode's
        # OPENCODE_CONFIG_CONTENT: overlay JSON for a single run without
        # writing config.json. Merged deeply so setting one key cannot wipe
        # its siblings in the same section.
        raw = os.environ.get('SYNTHETIX_CONFIG_CONTENT')
        if raw:
            try:
                overlay = json.loads(raw)
                if isinstance(overlay, dict):
                    cfg = _deep_merge(cfg, overlay)
            except Exception:
                pass

        # Join the key the installer generated to the key the gate checks.
        # security.api_key was read by verify_api_key and written by
        # api_keygen.py, but nothing loaded the file, so the gate compared
        # against an empty expected key and admitted everyone. This runs on
        # every load so `--rotate` takes effect without a stale copy in
        # config.json pinning the old key forever; save() keeps the file
        # value out of config.json for the same reason.
        sec = cfg.setdefault('security', {})
        if sec.get('api_key'):
            sec['api_key_source'] = 'config.json'
        elif os.environ.get('SYNTHETIX_API_KEY'):
            sec['api_key_source'] = 'env:SYNTHETIX_API_KEY'
        else:
            key_file = resolve_api_key_file(self.is_windows)
            key = read_api_key_file(key_file) if key_file else ''
            if key:
                sec['api_key'] = key
                sec['api_key_source'] = str(key_file)
        return cfg
    
    def _default_config(self) -> Dict[str, Any]:
        """Create default configuration"""
        return {
            'version': '2.0.0',
            'codename': 'Synthetix',
            'machines': {},
            'models': {},
            'skills': {},
            'certifications': {},
            'memory': {
                'selected_tier': 'warm',
                'custom_paths': [],
                'max_hot_mb': 512,
                'max_warm_gb': 10,
                'max_cold_gb': 100,
            },
            'api': {
                'host': '127.0.0.1',
                'port': 8192,
                'enabled': True,
                'cors_origins': ['http://127.0.0.1', 'http://localhost'],
                'rate_limit': 1000,
            },
            'scanner': {
                'scan_interval': 30,
                'deep_scan': True,
                'include_hidden': True,
                'safe_mode_access': True,
            },
            'bootstrap': {
                'auto_update': True,
                'update_channel': 'stable',
                'memory_tier': 'warm',
                'api_key_required': True,
            },
            'cross_machine': {
                'sync_enabled': True,
                'sync_interval': 60,
                'conflict_resolution': 'newest',
            },
            'integrations': {
                'part1_enabled': True,
                'part1_memory_path': '',
                'opencode_gateway_port': 4096,
                'thiscode_port': 8191,
                'chocolate_server_port': 80,
            },
            'security': {
                'api_key_required': True,
                'allowed_origins': [],
                'safe_mode_enabled': True,
                'hidden_access_enabled': True,
            }
        }
    
    def _detect_machines(self) -> Dict[str, MachineConfig]:
        """Detect available machines (Windows, Mint, WSL)"""
        machines = {}
        
        # Current machine
        hostname = platform.node()
        username = os.environ.get('USERNAME') or os.environ.get('USER', 'unknown')
        home = str(Path.home())
        
        if self.is_windows:
            machines['windows'] = MachineConfig(
                machine_id='windows',
                machine_type=MachineType.WINDOWS,
                hostname=hostname,
                ip_address=self._get_local_ip(),
                username=username,
                home_dir=home,
                temp_dirs=[
                    os.environ.get('TEMP', 'C:\\Temp'),
                    os.environ.get('TMP', 'C:\\Tmp'),
                    'C:\\Windows\\Temp',
                ],
                hidden_dirs=[
                    os.path.join(os.environ.get('APPDATA', ''), 'Microsoft\\Windows\\Start Menu'),
                    os.path.join(os.environ.get('LOCALAPPDATA', ''), 'Microsoft\\Windows'),
                    'C:\\ProgramData\\Microsoft\\Windows\\Start Menu',
                    'C:\\$Recycle.Bin',
                    'C:\\System Volume Information',
                ],
                safe_mode_paths=[
                    'C:\\Windows\\System32\\config\\systemprofile',
                    'C:\\Windows\\ServiceProfiles\\LocalService',
                    'C:\\Windows\\ServiceProfiles\\NetworkService',
                ],
                part1_root=r'E:\airflow_migration_project',
                part2_root=r'E:\airflow_migration_project\unified_system\iso_builder\part2',
                memory_root=r'E:\airflow_migration_project\unified_system\tools_memory',
                api_keys_path=r'F:\Users\User\AppData\Local\whatisthis\thiscode\keys.json',
                opencode_config_path=os.path.join(os.environ.get('USERPROFILE', ''), '.config', 'opencode', 'opencode.json'),
                thiscode_config_path=r'C:\Users\User\airflow_migration_project\chocolate_server\whatisthis\thiscode\config.json',
                chocolate_server_path=r'C:\Users\User\airflow_migration_project\chocolate_server',
                airflow_dags_path=r'C:\Users\User\airflow_migration_project\dags',
                # Bot-facing listeners on this host. The first group was
                # measured with Get-NetTCPConnection on 2026-12-13; 8191/8180
                # are configured expectations that were down at that moment
                # and stay named so a later scan can tell "down" from "unknown".
                localhost_ports={
                    'chocolate': 80,
                    'portal_https': 443,
                    'whatisthis': 8788,
                    'mode_chat': 8022,
                    'infinity_api': 5000,
                    'control_panel': 8000,
                    'opencode': 4096,
                    'opencode_alt': 4095,
                    'opencode_dev': 4097,
                    'opencode_dev2': 4098,
                    'opencode_dev3': 4099,
                    'thiscode': 8191,
                    'amd_llm': 8180,
                    'llama_cpp': 8181,
                    'ollama': 11434,
                    'duo_http': 8193,
                    'duo_extra': 8194,
                    'screensys': 8097,
                    'code_relay': 8095,
                    'public_bridge': 8096,
                    'portal_relay': 4196,
                    'portal_proxy': 8090,
                    'wsl_forward': 8082,
                    'ftp_control': 2121,
                    'ftp_passive': 2122,
                    'ftp_tls': 2123,
                    'ftp_data': 2124,
                    'airflow': 8091,
                    'localsync': 8092,
                    'postgres': 5433,
                    'redis': 6379,
                    'airflow_logs_1': 8793,
                    'airflow_logs_2': 8794,
                },
                is_primary=True
            )
            
            # Check for WSL
            try:
                import subprocess
                result = subprocess.run(['wsl', '-l', '-v'], capture_output=True, text=True, timeout=5)
                if 'Ubuntu-26.04' in result.stdout:
                    machines['wsl'] = MachineConfig(
                        machine_id='wsl',
                        machine_type=MachineType.WSL,
                        hostname='ubuntu-26.04',
                        ip_address='127.0.0.1',
                        username='this-project',
                        home_dir='/home/this-project',
                        temp_dirs=['/tmp', '/var/tmp'],
                        hidden_dirs=['/home/this-project/.*', '/root/.*'],
                        safe_mode_paths=['/proc', '/sys', '/dev'],
                        part1_root='/mnt/c/Users/User/airflow_migration_project',
                        part2_root='/mnt/e/airflow_migration_project/unified_system/iso_builder/part2',
                        memory_root='/mnt/e/airflow_migration_project/unified_system/tools_memory',
                        api_keys_path='/home/this-project/.config/whatisthis/keys.json',
                        opencode_config_path='/home/this-project/.config/opencode/opencode.json',
                        thiscode_config_path='/mnt/c/Users/User/airflow_migration_project/chocolate_server/whatisthis/thiscode/config.json',
                        chocolate_server_path='/mnt/c/Users/User/airflow_migration_project/chocolate_server',
                        airflow_dags_path='/mnt/c/Users/User/airflow_migration_project/dags',
                        localhost_ports={
                            'airflow': 8091,
                            'postgres': 5433,
                            'redis': 6379,
                            'localsync': 8092,
                            'portal_proxy': 8081,
                            'opencode': 4096,
                        },
                        is_primary=False
                    )
            except Exception:
                pass

            # The Mint VM is a separate Linux box reached over SSH from this
            # host. It is listed even when it is down: the scan then answers
            # reachable=false with the ssh reason instead of 404 'Machine not
            # found', which would hide the difference between "not configured"
            # and "not answering". Only ip/username/ports are used by the
            # remote port scan; unknown paths stay empty rather than guessed.
            # The address is DHCP (measured .131 on 2026-12-13) -- override
            # with MINT_HOST when VMware hands out a different lease.
            machines['mint'] = MachineConfig(
                machine_id='mint',
                machine_type=MachineType.MINT,
                hostname='mint-virtual-machine',
                ip_address=os.environ.get('MINT_HOST', '192.168.196.128'),
                username=os.environ.get('MINT_USER', 'mint'),
                home_dir='/home/mint',
                temp_dirs=[],
                hidden_dirs=[],
                safe_mode_paths=[],
                part1_root='',
                part2_root='',
                memory_root='',
                api_keys_path='',
                opencode_config_path='',
                thiscode_config_path='',
                chocolate_server_path='',
                airflow_dags_path='',
                # Measured on Mint 192.168.108.131 (ss -ltnp, 2026-12-13).
                # /mnt/D and /mnt/K are CIFS mounts of the Windows D:/K: shares
                # in fstab but were not mounted at measurement time.
                localhost_ports={
                    'ssh': 22, 'mail': 25, 'frontdoor': 80, 'samba': 139,
                    'samba_smb': 445, 'cups': 631, 'opencode': 4096,
                    'portal_relay': 4196, 'postgres': 5433, 'mode_chat': 8022,
                    'thiscode': 8080, 'portal_proxy': 8081, 'service_8085': 8085,
                    'service_8086': 8086, 'airflow': 8091, 'localsync': 8092,
                    'service_8099': 8099, 'wtagent': 8192, 'service_8321': 8321,
                    'localhtml_https': 8443, 'whatisthis': 8788,
                    'airflow_logs_1': 8793, 'airflow_logs_2': 8794,
                },
                is_primary=False
            )
                
        elif self.is_linux:
            # Check if Mint
            is_mint = False
            try:
                with open('/etc/os-release', 'r') as f:
                    if 'mint' in f.read().lower():
                        is_mint = True
            except Exception:
                pass
            
            mtype = MachineType.MINT if is_mint else MachineType.LINUX
            # The /mnt/c and /mnt/e paths are the WSL view of the Windows
            # drives and exist only inside WSL. On a real Linux box (Mint)
            # they do not exist, and mkdir under /mnt needs root -- the
            # agent's first run there died with PermissionError on /mnt/e
            # (memory/manager.py:54, measured 2026-12-10). Probe the mount
            # and fall back to this install's own tree plus $HOME, so a
            # native Linux install is writable without root.
            wsl_p1 = '/mnt/c/Users/User/airflow_migration_project'
            if Path(wsl_p1).exists():
                part1_root = wsl_p1
                part2_root = '/mnt/e/airflow_migration_project/unified_system/iso_builder/part2'
                memory_root = '/mnt/e/airflow_migration_project/unified_system/tools_memory'
                thiscode_config_path = wsl_p1 + '/chocolate_server/whatisthis/thiscode/config.json'
                chocolate_server_path = wsl_p1 + '/chocolate_server'
                airflow_dags_path = wsl_p1 + '/dags'
            else:
                # <prefix>/thiscode_agent/core/config.py -> prefix is 3 up.
                # In this layout both payloads merge into the prefix, so the
                # part1 and part2 roots are the same directory.
                prefix = Path(__file__).resolve().parent.parent.parent
                part1_root = str(prefix)
                part2_root = str(prefix)
                memory_root = str(Path.home() / 'synthetix_memory')
                thiscode_config_path = str(
                    prefix / 'chocolate_server' / 'whatisthis' / 'thiscode' / 'config.json')
                chocolate_server_path = str(prefix / 'chocolate_server')
                # This box's own Airflow dags folder when it has one (Mint
                # does), else the copy the installer shipped with part1.
                home_dags = Path.home() / 'airflow' / 'dags'
                airflow_dags_path = str(home_dags if home_dags.is_dir() else prefix / 'dags')
            machines['linux'] = MachineConfig(
                machine_id='linux',
                machine_type=mtype,
                hostname=hostname,
                ip_address=self._get_local_ip(),
                username=username,
                home_dir=home,
                temp_dirs=['/tmp', '/var/tmp'],
                hidden_dirs=[os.path.join(home, '.*'), '/root/.*'],
                safe_mode_paths=['/proc', '/sys', '/dev', '/run'],
                part1_root=part1_root,
                part2_root=part2_root,
                memory_root=memory_root,
                api_keys_path=os.path.join(home, '.config', 'whatisthis', 'keys.json'),
                opencode_config_path=os.path.join(home, '.config', 'opencode', 'opencode.json'),
                thiscode_config_path=thiscode_config_path,
                chocolate_server_path=chocolate_server_path,
                airflow_dags_path=airflow_dags_path,
                # Last measured on the Mint VM (192.168.108.128) before it went
                # unreachable; re-check with GET /scan/ports/linux once it answers.
                localhost_ports={
                    'ssh': 22,
                    'frontdoor': 80,
                    'airflow': 8091,
                    'localsync': 8092,
                    'opencode': 4096,
                    'portal_proxy': 8081,
                    'thiscode': 8080,
                    'service_8085': 8085,
                    'service_8099': 8099,
                    'localhtml_https': 8443,
                    'mode_chat': 8022,
                },
                is_primary=not machines.get('windows')
            )
        
        # Add from saved config
        for mid, mdata in self._config.get('machines', {}).items():
            if mid not in machines:
                # JSON holds machine_type as a plain string, and MachineConfig
                # annotates it as MachineType without converting. Machines built
                # above carry a real enum, but any machine that only exists in
                # the file (mint, wsl, a box added by hand) kept the raw str --
                # so every m.machine_type.value caller raised AttributeError and
                # GET /machines answered 500. Coerce here, once, at the load
                # boundary: the annotation becomes true for all callers.
                data = dict(mdata)
                raw = data.get('machine_type')
                if raw is not None and not isinstance(raw, MachineType):
                    try:
                        data['machine_type'] = MachineType(raw)
                    except ValueError:
                        # A type this build has never heard of still has to
                        # load: the machine may be reachable even though the
                        # enum does not name it. WINDOWS is the primary box and
                        # the least surprising fallback for an unknown OS.
                        data['machine_type'] = MachineType.WINDOWS
                machines[mid] = MachineConfig(**data)
        
        return machines
    
    def _get_local_ip(self) -> str:
        """Get local IP address"""
        try:
            import socket
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(('8.8.8.8', 80))
            ip = s.getsockname()[0]
            s.close()
            return ip
        except Exception:
            return '127.0.0.1'
    
    def _get_primary_machine(self) -> Optional[MachineConfig]:
        """Get primary machine config"""
        for m in self.machines.values():
            if m.is_primary:
                return m
        return list(self.machines.values())[0] if self.machines else None
    
    def _setup_memory_tiers(self) -> Dict[MemoryTier, Dict[str, Any]]:
        """Setup memory tier paths"""
        mem_config = self._config.get('memory', {})
        # The data root outranks the per-machine default: memory can then
        # live on another drive (SYNTHETIX_DATA_HOME) while machine config
        # stays where it is, which is the whole point of the split.
        data_home = resolve_data_home(self.is_windows)
        if data_home:
            base = data_home / 'memory'
        elif self.primary_machine:
            base = Path(self.primary_machine.memory_root)
        else:
            base = Path.home() / 'synthetix_memory'
        
        return {
            MemoryTier.HOT: {
                'path': str(base / 'hot'),
                'max_size_mb': mem_config.get('max_hot_mb', 512),
                'description': 'RAM-tier: immediate access, volatile'
            },
            MemoryTier.WARM: {
                'path': str(base / 'warm'),
                'max_size_gb': mem_config.get('max_warm_gb', 10),
                'description': 'SSD-tier: fast access, persistent'
            },
            MemoryTier.COLD: {
                'path': str(base / 'cold'),
                'max_size_gb': mem_config.get('max_cold_gb', 100),
                'description': 'HDD/Network-tier: large capacity'
            },
            MemoryTier.ARCHIVE: {
                'path': str(base / 'archive'),
                'max_size_gb': 1000,
                'description': 'Archive-tier: compressed, encrypted, long-term'
            }
        }
    
    def save(self):
        """Save configuration to file"""
        # Update machines in config
        self._config['machines'] = {
            mid: {
                'machine_id': m.machine_id,
                'machine_type': m.machine_type.value,
                'hostname': m.hostname,
                'ip_address': m.ip_address,
                'username': m.username,
                'home_dir': m.home_dir,
                'temp_dirs': m.temp_dirs,
                'hidden_dirs': m.hidden_dirs,
                'safe_mode_paths': m.safe_mode_paths,
                'part1_root': m.part1_root,
                'part2_root': m.part2_root,
                'memory_root': m.memory_root,
                'api_keys_path': m.api_keys_path,
                'opencode_config_path': m.opencode_config_path,
                'thiscode_config_path': m.thiscode_config_path,
                'chocolate_server_path': m.chocolate_server_path,
                'airflow_dags_path': m.airflow_dags_path,
                'localhost_ports': m.localhost_ports,
                'is_primary': m.is_primary,
            }
            for mid, m in self.machines.items()
        }
        
        self._config['memory']['selected_tier'] = self._config.get('memory', {}).get('selected_tier', 'warm')
        
        # A key loaded from config/api_key.json belongs to that file, not to
        # config.json. Writing it here would make the copy in config.json the
        # explicit winner on the next load, so after `--rotate` the stale
        # config.json key would keep being required and every client holding
        # the new key -- including this program's own UI -- would be rejected.
        out = dict(self._config)
        sec = out.get('security')
        if isinstance(sec, dict):
            sec = dict(sec)
            if str(sec.get('api_key_source', '')).endswith('api_key.json'):
                sec.pop('api_key', None)
                sec.pop('api_key_source', None)
            out['security'] = sec

        with open(self.config_path, 'w', encoding='utf-8') as f:
            json.dump(out, f, indent=2, ensure_ascii=False)
    
    def get(self, key: str, default: Any = None) -> Any:
        """Get config value by dot-notation key"""
        keys = key.split('.')
        val = self._config
        for k in keys:
            if isinstance(val, dict):
                val = val.get(k)
            else:
                return default
            if val is None:
                return default
        return val
    
    def set(self, key: str, value: Any):
        """Set config value by dot-notation key"""
        keys = key.split('.')
        val = self._config
        for k in keys[:-1]:
            if k not in val:
                val[k] = {}
            val = val[k]
        val[keys[-1]] = value
        self.save()
    
    def get_machine(self, machine_id: str) -> Optional[MachineConfig]:
        """Get machine config by ID"""
        return self.machines.get(machine_id)
    
    def get_all_machines(self) -> List[MachineConfig]:
        """Get all machine configs"""
        return list(self.machines.values())
    
    def get_primary_machine(self) -> Optional[MachineConfig]:
        """Get primary machine"""
        return self.primary_machine
    
    def get_memory_tier(self, tier: MemoryTier) -> Dict[str, Any]:
        """Get memory tier config"""
        return self.memory_tiers.get(tier, {})
    
    def get_all_memory_tiers(self) -> Dict[MemoryTier, Dict[str, Any]]:
        """Get all memory tiers"""
        return self.memory_tiers