"""
SynthetixLifecycle — Agent lifecycle management
================================================

Handles installation, updates, bootstrap, and self-repair.
"""

import os
import sys
import json
import shutil
import subprocess
import tempfile
import hashlib
from pathlib import Path
from typing import Dict, Any, Optional, List
from datetime import datetime
from dataclasses import dataclass

from .config import SynthetixConfig, MachineConfig, MachineType


@dataclass
class InstallPlan:
    """Installation plan"""
    target_machine: str
    components: List[str]
    memory_tier: str
    api_key: Optional[str]
    auto_start: bool
    create_shortcuts: bool
    register_service: bool


class SynthetixLifecycle:
    """Manages agent lifecycle: install, update, repair, uninstall"""
    
    def __init__(self, config: SynthetixConfig):
        self.config = config
        self.install_root = self._get_install_root()
        
    def _get_install_root(self) -> Path:
        """Get installation root directory"""
        if sys.platform == 'win32':
            return Path(os.environ.get('PROGRAMFILES', 'C:\\Program Files')) / 'Synthetix'
        else:
            return Path('/opt/synthetix')
    
    def create_installer(self, output_path: str = None) -> str:
        """Create standalone installer package"""
        if output_path is None:
            output_path = str(Path.home() / 'Downloads' / f'Synthetix-Installer-{datetime.utcnow().strftime("%Y%m%d")}.zip')
        
        import zipfile
        
        with zipfile.ZipFile(output_path, 'w', zipfile.ZIP_DEFLATED) as zf:
            # Add core agent files
            agent_root = Path(__file__).parent.parent.parent
            for root, dirs, files in os.walk(agent_root):
                # Skip __pycache__ and .git
                dirs[:] = [d for d in dirs if d not in ('__pycache__', '.git', '.pytest_cache')]
                for f in files:
                    if not f.endswith(('.pyc', '.pyo', '.pyd')):
                        full = Path(root) / f
                        rel = full.relative_to(agent_root)
                        zf.write(full, f'Synthetix/{rel}')
            
            # Add bootstrap script
            bootstrap = self._create_bootstrap_script()
            zf.writestr('Synthetix/bootstrap/install.py', bootstrap)
            
            # Add Windows batch wrapper
            zf.writestr('Synthetix/bootstrap/install.bat', 
                '@echo off\ncd /d "%~dp0"\npython install.py\npause\n')
            
            # Add autorun.inf for ISO
            zf.writestr('Synthetix/autorun.inf',
                '[AutoRun]\nopen=bootstrap\\install.bat\nlabel=Synthetix Agent\n')
        
        return output_path
    
    def _create_bootstrap_script(self) -> str:
        """Create bootstrap installer script"""
        return '''#!/usr/bin/env python3
"""
Synthetix Agent - Bootstrap Installer
Run this to install the agent on a new machine.
"""

import os
import sys
import json
import shutil
import subprocess
import platform
from pathlib import Path

def run_cmd(cmd, cwd=None):
    result = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, shell=True)
    if result.returncode != 0:
        print(f"FAILED: {cmd}")
        print(result.stderr)
        return False
    print(f"OK: {cmd}")
    return True

def main():
    print("=" * 60)
    print("Synthetix Agent - Bootstrap Installer")
    print("=" * 60)
    
    is_windows = platform.system().lower() == 'windows'
    
    # 1. Determine install location
    if is_windows:
        install_root = Path(os.environ.get('PROGRAMFILES', 'C:\\\\Program Files')) / 'Synthetix'
    else:
        install_root = Path('/opt/synthetix')
    
    print(f"Installing to: {install_root}")
    
    # 2. Create directories
    dirs = [
        install_root,
        install_root / 'core',
        install_root / 'models',
        install_root / 'skills',
        install_root / 'api',
        install_root / 'scanner',
        install_root / 'memory',
        install_root / 'certification',
        install_root / 'cross_machine',
        install_root / 'web_ui',
        install_root / 'config',
        install_root / 'logs',
        install_root / 'venv',
    ]
    for d in dirs:
        d.mkdir(parents=True, exist_ok=True)
        print(f"Created: {d}")
    
    # 3. Copy agent files
    source_root = Path(__file__).parent.parent
    copies = [
        (source_root / 'core', install_root / 'core'),
        (source_root / 'models', install_root / 'models'),
        (source_root / 'skills', install_root / 'skills'),
        (source_root / 'api', install_root / 'api'),
        (source_root / 'scanner', install_root / 'scanner'),
        (source_root / 'memory', install_root / 'memory'),
        (source_root / 'certification', install_root / 'certification'),
        (source_root / 'cross_machine', install_root / 'cross_machine'),
        (source_root / 'web_ui', install_root / 'web_ui'),
    ]
    for src, dst in copies:
        if src.exists():
            if dst.exists():
                shutil.rmtree(dst)
            shutil.copytree(src, dst)
            print(f"Copied: {src} -> {dst}")
    
    # 4. Create Python venv
    print("Creating Python virtual environment...")
    run_cmd(f"python -m venv {install_root / 'venv'}")
    pip = install_root / 'venv' / ('Scripts' if is_windows else 'bin') / 'pip'
    run_cmd(f'"{pip}" install requests psutil aiohttp fastapi uvicorn')
    
    # 5. Create config
    config_dir = Path.home() / ('.config' if not is_windows else 'AppData/Roaming') / 'Synthetix'
    config_dir.mkdir(parents=True, exist_ok=True)
    config_file = config_dir / 'config.json'
    
    if not config_file.exists():
        # Create default config
        default_config = {
            'version': '2.0.0',
            'codename': 'Synthetix',
            'machines': {},
            'memory': {'selected_tier': 'warm'},
            'api': {'host': '127.0.0.1', 'port': 8192, 'enabled': True},
            'integrations': {'part1_enabled': True},
        }
        with open(config_file, 'w') as f:
            json.dump(default_config, f, indent=2)
        print(f"Created config: {config_file}")
    
    # 6. Create startup scripts
    if is_windows:
        startup = install_root / 'start_synthetix.bat'
        startup.write_text(f"""@echo off
cd /d "{install_root}"
call venv\\Scripts\\activate.bat
python -m core.agent
""")
    else:
        startup = install_root / 'start_synthetix.sh'
        startup.write_text(f"""#!/bin/bash
cd "{install_root}"
source venv/bin/activate
python -m core.agent
""")
        os.chmod(startup, 0o755)
    
    # 7. Verify
    required = [
        install_root / 'core' / 'agent.py',
        install_root / 'core' / 'config.py',
        install_root / 'venv' / ('Scripts' if is_windows else 'bin') / 'python',
    ]
    for f in required:
        if not f.exists():
            print(f"MISSING: {f}")
            return 1
    
    print("=" * 60)
    print("Installation Complete!")
    print(f"Run: {startup}")
    print("=" * 60)
    return 0

if __name__ == "__main__":
    sys.exit(main())
'''
    
    def install(self, plan: InstallPlan) -> bool:
        """Execute installation plan"""
        print(f"Installing Synthetix on {plan.target_machine}")
        
        machine = self.config.get_machine(plan.target_machine)
        if not machine:
            print(f"Unknown machine: {plan.target_machine}")
            return False
        
        # Create install directory
        self.install_root.mkdir(parents=True, exist_ok=True)
        
        # Copy core files
        agent_root = Path(__file__).parent.parent.parent
        for component in plan.components:
            src = agent_root / component
            dst = self.install_root / component
            if src.exists():
                if dst.exists():
                    shutil.rmtree(dst)
                shutil.copytree(src, dst)
                print(f"Installed: {component}")
        
        # Create venv
        venv_dir = self.install_root / 'venv'
        subprocess.run([sys.executable, '-m', 'venv', str(venv_dir)], check=True)
        
        # Install dependencies
        pip = venv_dir / ('Scripts' if sys.platform == 'win32' else 'bin') / 'pip'
        subprocess.run([str(pip), 'install', 'requests', 'psutil', 'aiohttp', 'fastapi', 'uvicorn'], check=True)
        
        # Create config
        config_dir = self.install_root / 'config'
        config_dir.mkdir(exist_ok=True)
        
        machine_config = {
            'machine_id': machine.machine_id,
            'machine_type': machine.machine_type.value,
            'api_key': plan.api_key,
            'memory_tier': plan.memory_tier,
        }
        
        with open(config_dir / 'machine.json', 'w') as f:
            json.dump(machine_config, f, indent=2)
        
        # Create startup script
        if sys.platform == 'win32':
            startup = self.install_root / 'start.bat'
            startup.write_text(f'''@echo off
cd /d "{self.install_root}"
call venv\\Scripts\\activate.bat
python -m core.agent
''')
        else:
            startup = self.install_root / 'start.sh'
            startup.write_text(f'''#!/bin/bash
cd "{self.install_root}"
source venv/bin/activate
python -m core.agent
''')
            os.chmod(startup, 0o755)
        
        # Register as service if requested
        if plan.register_service:
            self._register_service(machine, plan)
        
        # Create shortcuts if requested
        if plan.create_shortcuts:
            self._create_shortcuts(machine)
        
        print(f"Installation complete on {plan.target_machine}")
        return True
    
    def _register_service(self, machine: MachineConfig, plan: InstallPlan):
        """Register as system service"""
        if sys.platform == 'win32':
            # Windows service via nssm or sc
            pass
        else:
            # systemd service
            service_content = f'''[Unit]
Description=Synthetix Agent
After=network.target

[Service]
Type=simple
User={machine.username}
WorkingDirectory={self.install_root}
ExecStart={self.install_root}/venv/bin/python -m core.agent
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
'''
            service_path = Path('/etc/systemd/system/synthetix.service')
            service_path.write_text(service_content)
            subprocess.run(['systemctl', 'daemon-reload'], check=True)
            subprocess.run(['systemctl', 'enable', 'synthetix'], check=True)
            if plan.auto_start:
                subprocess.run(['systemctl', 'start', 'synthetix'], check=True)
    
    def _create_shortcuts(self, machine: MachineConfig):
        """Create desktop/menu shortcuts"""
        pass
    
    def update(self, version: str = 'latest') -> bool:
        """Update agent to new version"""
        print(f"Updating Synthetix to {version}")
        
        # Backup current installation
        backup_dir = self.install_root.parent / f'Synthetix-backup-{datetime.utcnow().strftime("%Y%m%d-%H%M%S")}'
        shutil.copytree(self.install_root, backup_dir)
        print(f"Backed up to: {backup_dir}")
        
        # Download new version (would fetch from GitHub/releases)
        # For now, just reinstall from local source
        agent_root = Path(__file__).parent.parent.parent
        for component in ['core', 'models', 'skills', 'api', 'scanner', 'memory', 'certification', 'cross_machine', 'web_ui']:
            src = agent_root / component
            dst = self.install_root / component
            if src.exists():
                if dst.exists():
                    shutil.rmtree(dst)
                shutil.copytree(src, dst)
        
        # Update dependencies
        pip = self.install_root / 'venv' / ('Scripts' if sys.platform == 'win32' else 'bin') / 'pip'
        subprocess.run([str(pip), 'install', '--upgrade', 'requests', 'psutil', 'aiohttp', 'fastapi', 'uvicorn'], check=True)
        
        print("Update complete")
        return True
    
    def repair(self) -> bool:
        """Repair installation"""
        print("Repairing Synthetix installation...")
        
        # Verify all components
        required = ['core', 'models', 'skills', 'api', 'scanner', 'memory', 'certification', 'cross_machine', 'web_ui']
        for component in required:
            dst = self.install_root / component
            src = Path(__file__).parent.parent.parent / component
            if not dst.exists() or not any(dst.iterdir()):
                if src.exists():
                    if dst.exists():
                        shutil.rmtree(dst)
                    shutil.copytree(src, dst)
                    print(f"Repaired: {component}")
        
        # Fix venv
        venv_dir = self.install_root / 'venv'
        if not (venv_dir / 'pyvenv.cfg').exists():
            subprocess.run([sys.executable, '-m', 'venv', str(venv_dir)], check=True)
            pip = venv_dir / ('Scripts' if sys.platform == 'win32' else 'bin') / 'pip'
            subprocess.run([str(pip), 'install', 'requests', 'psutil', 'aiohttp', 'fastapi', 'uvicorn'], check=True)
        
        # Fix config
        config_dir = self.install_root / 'config'
        config_dir.mkdir(exist_ok=True)
        
        print("Repair complete")
        return True
    
    def uninstall(self, keep_config: bool = True, keep_memory: bool = True) -> bool:
        """Uninstall agent"""
        print("Uninstalling Synthetix...")
        
        # Stop service
        if sys.platform != 'win32':
            subprocess.run(['systemctl', 'stop', 'synthetix'], capture_output=True)
            subprocess.run(['systemctl', 'disable', 'synthetix'], capture_output=True)
            service_path = Path('/etc/systemd/system/synthetix.service')
            if service_path.exists():
                service_path.unlink()
        
        # Remove install directory (except config/memory if requested)
        if self.install_root.exists():
            if keep_config:
                config_backup = self.install_root.parent / 'Synthetix-config-backup'
                shutil.copytree(self.install_root / 'config', config_backup)
            
            if keep_memory:
                memory_backup = self.install_root.parent / 'Synthetix-memory-backup'
                if (self.install_root / 'memory').exists():
                    shutil.copytree(self.install_root / 'memory', memory_backup)
            
            shutil.rmtree(self.install_root)
        
        # Restore config if requested
        if keep_config:
            config_backup = self.install_root.parent / 'Synthetix-config-backup'
            if config_backup.exists():
                self.install_root.mkdir(parents=True)
                shutil.copytree(config_backup, self.install_root / 'config')
        
        print("Uninstall complete")
        return True


def create_lifecycle(config: SynthetixConfig) -> SynthetixLifecycle:
    """Factory function"""
    return SynthetixLifecycle(config)