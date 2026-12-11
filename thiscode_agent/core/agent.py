"""
SynthetixAgent — Main agent class
==================================

The core agent that orchestrates all components:
- Model management
- Skill system
- API server
- Localhost scanner
- Memory management
- Certification
- Cross-machine sync
- Self-update capability
"""

import os
import sys
import json
import time
import uuid
import asyncio
import threading
import subprocess
from pathlib import Path
from typing import Dict, Any, Optional, List, Callable
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum

from .config import SynthetixConfig, MachineConfig, MachineType, MemoryTier


class AgentState(Enum):
    INITIALIZING = "initializing"
    READY = "ready"
    RUNNING = "running"
    UPDATING = "updating"
    ERROR = "error"
    SHUTTING_DOWN = "shutting_down"


@dataclass
class AgentCapabilities:
    """What the agent can do"""
    can_scan_localhost: bool = True
    can_access_hidden_files: bool = True
    can_safe_mode: bool = True
    can_cross_machine: bool = True
    can_self_update: bool = True
    can_manage_models: bool = True
    can_manage_skills: bool = True
    can_certify: bool = True
    can_generate_api: bool = True
    can_visual_pipeline: bool = True
    can_access_db: bool = True
    can_run_scripts: bool = True
    supported_languages: List[str] = field(default_factory=lambda: [
        'python', 'javascript', 'typescript', 'powershell', 'bash',
        'sql', 'csharp', 'go', 'rust', 'html', 'css', 'json', 'yaml'
    ])
    supported_databases: List[str] = field(default_factory=lambda: [
        'sqlite', 'postgresql', 'mysql', 'redis', 'mongodb'
    ])


class SynthetixAgent:
    """Main agent class"""
    
    def __init__(self, config: Optional[SynthetixConfig] = None, config_path: Optional[str] = None):
        self.config = config or SynthetixConfig(config_path)
        self.state = AgentState.INITIALIZING
        self.agent_id = str(uuid.uuid4())[:8]
        self.start_time = datetime.utcnow()
        self.capabilities = AgentCapabilities()
        
        # Component references (lazy loaded)
        self._model_manager = None
        self._skill_manager = None
        self._api_server = None
        self._scanner = None
        self._memory = None
        self._certification = None
        self._cross_machine = None
        self._visual_pipeline = None
        
        # Event hooks
        self._hooks: Dict[str, List[Callable]] = {}
        
        # Background tasks
        self._bg_tasks: List[asyncio.Task] = []
        self._running = False
        
    def initialize(self) -> bool:
        """Initialize all components"""
        try:
            self._emit('initializing')
            
            # Verify Part 1 integration
            if self.config.get('integrations.part1_enabled'):
                self._verify_part1()
            
            # Initialize core components
            self._init_memory()
            self._init_scanner()
            self._init_model_manager()
            self._init_skill_manager()
            self._init_certification()
            self._init_cross_machine()
            self._init_api()
            
            self.state = AgentState.READY
            self._emit('ready')
            return True
            
        except Exception as e:
            self.state = AgentState.ERROR
            self._emit('error', str(e))
            return False
    
    def _verify_part1(self):
        """Verify Part 1 components are available"""
        part1_root = Path(self.config.get('integrations.part1_memory_path') or 
                         self.config.primary_machine.memory_root)
        
        required = [
            part1_root / 'folders',
            part1_root / 'files',
            part1_root / 'certification',
            part1_root / 'intermediate',
        ]
        
        for path in required:
            if not path.exists():
                path.mkdir(parents=True, exist_ok=True)
        
        # Verify opencode gateway.
        # The gateway is not always on 4096: when an orphaned socket holds
        # that port, Windows leaves it bound to a dead pid, no gateway can
        # bind there, and opencode moves to OPENCODE_GATEWAY_PORT instead
        # (start_all.ps1 sets 4097 in that case). start_all.ps1 exports the
        # var, so ask the environment before the stored config -- otherwise
        # a gateway answering on 4097 is reported as "not accessible" while
        # it responds next door. Measured on 2026-10-13: 4096 unbound,
        # 4097 answering HTTP 200, and this line printed a warning about
        # 4096 regardless.
        gateway_port = int(
            os.environ.get('OPENCODE_GATEWAY_PORT')
            or self.config.get('integrations.opencode_gateway_port', 4096)
        )
        self._check_port('127.0.0.1', gateway_port, 'opencode gateway',
                         fallbacks=(4096, 4097))

        # Verify ThisCode
        thiscode_port = self.config.get('integrations.thiscode_port', 8191)
        self._check_port('127.0.0.1', thiscode_port, 'thiscode')
        
        # Verify Chocolate Server
        choco_port = self.config.get('integrations.chocolate_server_port', 80)
        self._check_port('127.0.0.1', choco_port, 'chocolate server')
    
    def _check_port(self, host: str, port: int, name: str, fallbacks=()):
        """Check if a port is accessible.

        With fallbacks a miss probes those ports before complaining, so a
        service that simply moved says where it really is instead of being
        declared down. An exception used to be swallowed entirely, which
        hid real failures as well as harmless ones.
        """
        import socket

        def probe(p: int) -> bool:
            try:
                sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                sock.settimeout(2)
                res = sock.connect_ex((host, p))
                sock.close()
                return res == 0
            except Exception:
                return False

        if probe(port):
            return
        for fb in fallbacks:
            if fb != port and probe(fb):
                print(f"{name}: not on {host}:{port}, but answering on {fb} (moved)")
                return
        print(f"Warning: {name} not accessible on {host}:{port}")
    
    def _init_memory(self):
        """Initialize memory system"""
        try:
            from ..memory.manager import SynthetixMemory
        except ImportError:
            from memory.manager import SynthetixMemory
        self._memory = SynthetixMemory(self.config)
        self._memory.initialize()
    
    def _init_scanner(self):
        """Initialize localhost scanner"""
        try:
            from ..scanner.localhost_scanner import SynthetixScanner
        except ImportError:
            from scanner.localhost_scanner import SynthetixScanner
        self._scanner = SynthetixScanner(self.config)
    
    def _init_model_manager(self):
        """Initialize model manager"""
        try:
            from ..models.manager import SynthetixModelManager
        except ImportError:
            from models.manager import SynthetixModelManager
        self._model_manager = SynthetixModelManager(self.config)
    
    def _init_skill_manager(self):
        """Initialize skill manager"""
        try:
            from ..skills.manager import SynthetixSkillManager
        except ImportError:
            from skills.manager import SynthetixSkillManager
        self._skill_manager = SynthetixSkillManager(self.config)
        # Skills delegate back to this agent rather than reimplementing what
        # it already does. The manager's execute() takes only an exec_context,
        # so the handle has to be injected at construction; without it every
        # skill resolves, runs, and then fails on the first get_agent() call.
        try:
            from ..synthetix_skills import set_agent
        except ImportError:
            from synthetix_skills import set_agent
        set_agent(self)
    
    def _init_certification(self):
        """Initialize certification system"""
        try:
            from ..certification.manager import SynthetixCertification
        except ImportError:
            from certification.manager import SynthetixCertification
        self._certification = SynthetixCertification(self.config)
    
    def _init_cross_machine(self):
        """Initialize cross-machine sync"""
        try:
            from ..cross_machine.sync import SynthetixCrossMachine
        except ImportError:
            from cross_machine.sync import SynthetixCrossMachine
        self._cross_machine = SynthetixCrossMachine(self.config)
    
    def _init_api(self):
        """Initialize API server"""
        try:
            from ..api.server import SynthetixAPIServer
        except ImportError:
            from api.server import SynthetixAPIServer
        self._api_server = SynthetixAPIServer(self.config, self)
    
    def _init_visual_pipeline(self):
        """Initialize visual pipeline designer"""
        try:
            from ..web_ui.pipeline_designer import SynthetixPipelineDesigner
        except ImportError:
            from web_ui.pipeline_designer import SynthetixPipelineDesigner
        self._visual_pipeline = SynthetixPipelineDesigner(self.config, self)
    
    # Component accessors
    @property
    def model_manager(self):
        if self._model_manager is None:
            self._init_model_manager()
        return self._model_manager
    
    @property
    def skill_manager(self):
        if self._skill_manager is None:
            self._init_skill_manager()
        return self._skill_manager
    
    @property
    def scanner(self):
        if self._scanner is None:
            self._init_scanner()
        return self._scanner
    
    @property
    def memory(self):
        if self._memory is None:
            self._init_memory()
        return self._memory
    
    @property
    def certification(self):
        if self._certification is None:
            self._init_certification()
        return self._certification
    
    @property
    def cross_machine(self):
        if self._cross_machine is None:
            self._init_cross_machine()
        return self._cross_machine
    
    @property
    def api(self):
        if self._api_server is None:
            self._init_api()
        return self._api_server
    
    @property
    def visual_pipeline(self):
        if self._visual_pipeline is None:
            self._init_visual_pipeline()
        return self._visual_pipeline
    
    # Event system
    def on(self, event: str, callback: Callable):
        """Register event hook"""
        if event not in self._hooks:
            self._hooks[event] = []
        self._hooks[event].append(callback)
    
    def _emit(self, event: str, *args, **kwargs):
        """Emit event to hooks"""
        for callback in self._hooks.get(event, []):
            try:
                callback(*args, **kwargs)
            except Exception as e:
                print(f"Hook error [{event}]: {e}")
    
    # High-level operations
    @staticmethod
    def _scan_to_dict(result) -> Dict[str, Any]:
        """Serialize ScanResult (and its nested dataclasses) to JSON-safe dict"""
        from dataclasses import asdict, is_dataclass
        if is_dataclass(result):
            return asdict(result)
        return result

    def scan_localhost(self, machine_id: str = None, deep: bool = True) -> Dict[str, Any]:
        """Scan localhost on specified machine"""
        machine = self.config.get_machine(machine_id) if machine_id else self.config.primary_machine
        return self._scan_to_dict(self.scanner.scan(machine, deep=deep))

    def scan_all_machines(self, deep: bool = True) -> Dict[str, Any]:
        """Scan localhost on all configured machines"""
        results = {}
        for machine in self.config.get_all_machines():
            results[machine.machine_id] = self._scan_to_dict(self.scanner.scan(machine, deep=deep))
        return results
    
    def get_file(self, path: str, machine_id: str = None) -> Dict[str, Any]:
        """Read file from any machine (including hidden)"""
        machine = self.config.get_machine(machine_id) if machine_id else self.config.primary_machine
        return self.scanner.read_file(machine, path)
    
    def write_file(self, path: str, content: str, machine_id: str = None) -> bool:
        """Write file to any machine"""
        machine = self.config.get_machine(machine_id) if machine_id else self.config.primary_machine
        return self.scanner.write_file(machine, path, content)
    
    def list_files(self, path: str, machine_id: str = None, include_hidden: bool = True) -> List[Dict]:
        """List files on any machine"""
        machine = self.config.get_machine(machine_id) if machine_id else self.config.primary_machine
        return self.scanner.list_files(machine, path, include_hidden)
    
    def execute_command(self, command: str, machine_id: str = None, shell: str = 'auto') -> Dict[str, Any]:
        """Execute command on any machine"""
        machine = self.config.get_machine(machine_id) if machine_id else self.config.primary_machine
        return self.scanner.execute(machine, command, shell)
    
    def run_script(self, script_path: str, args: List[str] = None, machine_id: str = None) -> Dict[str, Any]:
        """Run script file on any machine"""
        machine = self.config.get_machine(machine_id) if machine_id else self.config.primary_machine
        return self.scanner.run_script(machine, script_path, args or [])
    
    # Memory operations
    def memory_put(self, key: str, value: Any, tier: MemoryTier = MemoryTier.WARM, tags: List[str] = None) -> bool:
        """Store value in memory"""
        return self.memory.put(key, value, tier, tags)
    
    def memory_get(self, key: str, tier: MemoryTier = None) -> Any:
        """Retrieve value from memory"""
        return self.memory.get(key, tier)
    
    def memory_delete(self, key: str, tier: MemoryTier = None) -> bool:
        """Delete value from memory"""
        return self.memory.delete(key, tier)
    
    def memory_search(self, query: str, tier: MemoryTier = None) -> List[Dict]:
        """Search memory"""
        return self.memory.search(query, tier)
    
    def memory_select_tier(self, tier: MemoryTier):
        """Select active memory tier"""
        self.config.set('memory.selected_tier', tier.value)
    
    # Model operations
    def list_models(self, provider: str = None, tier: str = None) -> List[Dict]:
        """List available models"""
        return self.model_manager.list_models(provider, tier)
    
    def get_model(self, model_id: str) -> Optional[Dict]:
        """Get model info"""
        return self.model_manager.get_model(model_id)

    def route_model(self) -> Dict:
        """Live auto-connection read; fixed route, no caller input."""
        return self.model_manager.route_model()

    def get_model_info(self, model_id: str) -> Optional[Dict]:
        """Get model info as a JSON-safe dict

        GET /models/{model_id} called this on the agent, where it did not
        exist -- only model_manager.get_model_info() did -- so an unknown
        model id raised AttributeError and came back as a 500 on a route
        that explicitly intends a 404.
        """
        return self.model_manager.get_model_info(model_id)
    
    def call_model(self, model_id: str, messages: List[Dict], **kwargs) -> Dict:
        """Call a model"""
        return self.model_manager.call(model_id, messages, **kwargs)
    
    def install_model(self, model_spec: Dict) -> bool:
        """Install a new model"""
        return self.model_manager.install(model_spec)
    
    # Skill operations
    def list_skills(self) -> List[Dict]:
        """List installed skills"""
        return self.skill_manager.list_skills()
    
    def install_skill(self, skill_id: str, source: str = None) -> bool:
        """Install a skill"""
        return self.skill_manager.install(skill_id, source)
    
    def remove_skill(self, skill_id: str) -> bool:
        """Remove a skill"""
        return self.skill_manager.remove(skill_id)
    
    def compose_skills(self, skill_ids: List[str], name: str) -> str:
        """Compose multiple skills into a new one"""
        return self.skill_manager.compose(skill_ids, name)
    
    # Certification
    def certify(self, target_type: str, target_id: str, level: str = 'silver') -> Dict:
        """Certify a program/file/tool"""
        return self.certification.certify(target_type, target_id, level)
    
    def get_certification(self, cert_id: str) -> Optional[Dict]:
        """Get certification info"""
        return self.certification.get(cert_id)
    
    def verify_certification(self, cert_id: str) -> bool:
        """Verify a certification"""
        return self.certification.verify(cert_id)
    
    # Cross-machine
    def sync_machines(self, source: str, target: str) -> Dict:
        """Sync memory/files between machines"""
        return self.cross_machine.sync(source, target)
    
    def get_machine_status(self, machine_id: str = None) -> Dict:
        """Get machine status"""
        machine = self.config.get_machine(machine_id) if machine_id else self.config.primary_machine
        return self.cross_machine.get_status(machine)
    
    # API generation
    def generate_api(self, spec: Dict) -> Dict:
        """Generate API from specification"""
        return self.api.generate(spec)
    
    def deploy_api(self, api_id: str, target: str = 'local') -> Dict:
        """Deploy generated API"""
        return self.api.deploy(api_id, target)
    
    # Visual pipeline
    def create_pipeline(self, name: str) -> str:
        """Create new visual pipeline"""
        return self.visual_pipeline.create(name)
    
    def load_pipeline(self, pipeline_id: str) -> Dict:
        """Load pipeline"""
        return self.visual_pipeline.load(pipeline_id)
    
    def generate_dag_from_pipeline(self, pipeline_id: str) -> str:
        """Generate Airflow DAG from visual pipeline"""
        return self.visual_pipeline.generate_dag(pipeline_id)
    
    # Self-update
    def check_updates(self) -> Dict:
        """Check for updates"""
        return self._check_updates()
    
    def apply_update(self, update_id: str) -> bool:
        """Apply update"""
        return self._apply_update(update_id)
    
    def backup_memory(self, tier: MemoryTier = None) -> str:
        """Backup memory to archive"""
        return self.memory.backup(tier)
    
    def restore_memory(self, backup_id: str, tier: MemoryTier = None) -> bool:
        """Restore memory from backup"""
        return self.memory.restore(backup_id, tier)
    
    # Lifecycle
    def start(self):
        """Start agent (background tasks)"""
        if self._running:
            return
        self._running = True
        self.state = AgentState.RUNNING
        
        # Start background sync
        if self.config.get('cross_machine.sync_enabled'):
            self._bg_tasks.append(asyncio.create_task(self._sync_loop()))
        
        # Start API server
        if self.config.get('api.enabled'):
            self._bg_tasks.append(asyncio.create_task(self._api_server.run()))
        
        self._emit('started')
    
    def stop(self):
        """Stop agent"""
        self._running = False
        self.state = AgentState.SHUTTING_DOWN
        
        # Cancel background tasks
        for task in self._bg_tasks:
            task.cancel()
        self._bg_tasks.clear()
        
        # Stop API
        if self._api_server:
            self._api_server.stop()
        
        self._emit('stopped')
    
    async def _sync_loop(self):
        """Background cross-machine sync"""
        interval = self.config.get('cross_machine.sync_interval', 60)
        while self._running:
            try:
                await asyncio.sleep(interval)
                if self._running:
                    self.cross_machine.sync_all()
            except asyncio.CancelledError:
                break
            except Exception as e:
                print(f"Sync error: {e}")
    
    def _check_updates(self) -> Dict:
        """Check for updates"""
        # Would check GitHub releases, etc.
        return {'available': False, 'current_version': self.config._config.get('version', '2.0.0')}
    
    def _apply_update(self, update_id: str) -> bool:
        """Apply update"""
        # Would download and apply update
        return False
    
    def get_status(self) -> Dict:
        """Get agent status"""
        return {
            'agent_id': self.agent_id,
            'state': self.state.value,
            'uptime': (datetime.utcnow() - self.start_time).total_seconds(),
            'machines': len(self.config.machines),
            'primary_machine': self.config.primary_machine.machine_id if self.config.primary_machine else None,
            'memory_tier': self.config.get('memory.selected_tier'),
            'api_running': self._api_server is not None and self._api_server.running,
            'bg_tasks': len(self._bg_tasks),
            'capabilities': self.capabilities.__dict__,
        }
    
    def __enter__(self):
        self.initialize()
        self.start()
        return self
    
    def __exit__(self, exc_type, exc_val, exc_tb):
        self.stop()


def create_agent(config_path: str = None) -> SynthetixAgent:
    """Factory function to create an agent that is actually initialized.

    This used to return a brand-new object whose state stayed INITIALIZING
    and whose components were all None. Both smoke_test and e2e_api_test
    therefore reported `state: initializing` and `api_running: False` even
    while the API answered every request -- the field was honest about an
    object nobody had started, but useless as a health signal. Running
    initialize() here makes the factory's contract match what callers
    assume, and it finally exercises the lifecycle those tests skipped.
    """
    config = SynthetixConfig(config_path) if config_path else SynthetixConfig()
    agent = SynthetixAgent(config)
    agent.initialize()
    return agent