"""
SynthetixSkillManager — Skill management system
================================================

Handles skill installation, composition, and execution.
Skills are reusable code modules that can be composed.
"""

import os
import json
import importlib.util
import subprocess
import threading
from pathlib import Path
from typing import Dict, Any, Optional, List, Callable
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum


class SkillType(Enum):
    PYTHON = "python"
    JAVASCRIPT = "javascript"
    TYPESCRIPT = "typescript"
    POWERSHELL = "powershell"
    BASH = "bash"
    SQL = "sql"
    COMPOSITE = "composite"
    MARKDOWN = "markdown"


class SkillScope(Enum):
    GLOBAL = "global"      # Available everywhere
    PROJECT = "project"    # Project-specific
    SESSION = "session"    # Session-only


@dataclass
class Skill:
    """Skill definition"""
    skill_id: str
    name: str
    version: str
    skill_type: SkillType
    scope: SkillScope
    description: str
    entry_point: str  # module:function or script path
    source_path: str
    dependencies: List[str] = field(default_factory=list)
    permissions: List[str] = field(default_factory=list)
    tags: List[str] = field(default_factory=list)
    config_schema: Dict[str, Any] = field(default_factory=dict)
    default_config: Dict[str, Any] = field(default_factory=dict)
    enabled: bool = True
    auto_update: bool = True
    installed_at: str = field(default_factory=lambda: datetime.utcnow().isoformat() + 'Z')
    metadata: Dict[str, Any] = field(default_factory=dict)
    
    def to_dict(self) -> Dict:
        return {
            'skill_id': self.skill_id,
            'name': self.name,
            'version': self.version,
            'skill_type': self.skill_type.value,
            'scope': self.scope.value,
            'description': self.description,
            'entry_point': self.entry_point,
            'source_path': self.source_path,
            'dependencies': self.dependencies,
            'permissions': self.permissions,
            'tags': self.tags,
            'config_schema': self.config_schema,
            'default_config': self.default_config,
            'enabled': self.enabled,
            'auto_update': self.auto_update,
            'installed_at': self.installed_at,
            'metadata': self.metadata,
        }


class SynthetixSkillManager:
    """Manages skills"""
    
    def __init__(self, config):
        self.config = config
        self.skills: Dict[str, Skill] = {}
        self._loaded_modules: Dict[str, Any] = {}
        self._skill_functions: Dict[str, Callable] = {}
        self._lock = threading.RLock()
        self._skills_dir = Path(config.get('skills.path', '')) or Path(__file__).parent.parent.parent / 'skills'
        self._skills_dir.mkdir(parents=True, exist_ok=True)
        self._load_skills()
    
    def _load_skills(self):
        """Load built-in and discovered skills"""
        # Built-in skills
        builtin = [            Skill(
                skill_id="synthetix.filesystem",
                name="Filesystem Operations",
                version="1.0.0",
                skill_type=SkillType.PYTHON,
                scope=SkillScope.GLOBAL,
                description="Read, write, list, search files across machines",
                entry_point="synthetix_skills.filesystem:execute",
                source_path="skills/filesystem.py",
                dependencies=[],
                permissions=["file_read", "file_write", "file_list", "file_search"],
                config_schema={
                    "type": "object",
                    "properties": {
                        "machine_id": {"type": "string"},
                        "include_hidden": {"type": "boolean", "default": True}
                    }
                },
                default_config={"include_hidden": True},
                tags=["filesystem", "cross-machine", "core"]
            ),
            Skill(
                skill_id="synthetix.terminal",
                name="Terminal Execution",
                version="1.0.0",
                skill_type=SkillType.PYTHON,
                scope=SkillScope.GLOBAL,
                description="Execute commands on Windows/Linux/Mint",
                entry_point="synthetix_skills.terminal:execute",
                source_path="skills/terminal.py",
                dependencies=[],
                permissions=["command_exec", "script_run"],
                config_schema={
                    "type": "object",
                    "properties": {
                        "machine_id": {"type": "string"},
                        "shell": {"type": "string", "enum": ["auto", "powershell", "bash", "cmd"], "default": "auto"},
                        "timeout": {"type": "integer", "default": 60}
                    }
                },
                default_config={"shell": "auto", "timeout": 60},
                tags=["terminal", "execution", "cross-machine", "core"]
            ),
            Skill(
                skill_id="synthetix.model_caller",
                name="Model Calling",
                version="1.0.0",
                skill_type=SkillType.PYTHON,
                scope=SkillScope.GLOBAL,
                description="Call AI models (free, paid, local)",
                entry_point="synthetix_skills.model_caller:execute",
                source_path="skills/model_caller.py",
                dependencies=["synthetix.models"],
                permissions=["model_call"],
                config_schema={
                    "type": "object",
                    "properties": {
                        "model_id": {"type": "string"},
                        "max_tokens": {"type": "integer", "default": 2048},
                        "temperature": {"type": "number", "default": 0.7}
                    }
                },
                default_config={"max_tokens": 2048, "temperature": 0.7},
                tags=["ai", "models", "core"]
            ),
            Skill(
                skill_id="synthetix.code_gen",
                name="Code Generation",
                version="1.0.0",
                skill_type=SkillType.PYTHON,
                scope=SkillScope.GLOBAL,
                description="Generate code from specifications",
                entry_point="synthetix_skills.code_gen:execute",
                source_path="skills/code_gen.py",
                dependencies=["synthetix.model_caller"],
                permissions=["code_gen", "file_write"],
                config_schema={
                    "type": "object",
                    "properties": {
                        "language": {"type": "string"},
                        "spec": {"type": "object"},
                        "template": {"type": "string"}
                    }
                },
                tags=["code-gen", "ai", "development"]
            ),
            Skill(
                skill_id="synthetix.pipeline_designer",
                name="Visual Pipeline Designer",
                version="1.0.0",
                skill_type=SkillType.PYTHON,
                scope=SkillScope.GLOBAL,
                description="Create and manage visual pipelines",
                entry_point="synthetix_skills.pipeline_designer:execute",
                source_path="skills/pipeline_designer.py",
                dependencies=["synthetix.web_ui"],
                permissions=["pipeline_create", "pipeline_edit", "dag_generate"],
                tags=["visual", "pipeline", "dag", "airflow"]
            ),
            Skill(
                skill_id="synthetix.certification",
                name="Certification Manager",
                version="1.0.0",
                skill_type=SkillType.PYTHON,
                scope=SkillScope.GLOBAL,
                description="Certify programs, files, tools",
                entry_point="synthetix_skills.certification:execute",
                source_path="skills/certification.py",
                dependencies=["synthetix.certification"],
                permissions=["cert_create", "cert_verify", "cert_revoke"],
                tags=["certification", "security", "audit"]
            ),
            Skill(
                skill_id="synthetix.memory",
                name="Memory Operations",
                version="1.0.0",
                skill_type=SkillType.PYTHON,
                scope=SkillScope.GLOBAL,
                description="Store, retrieve, search memory across tiers",
                entry_point="synthetix_skills.memory:execute",
                source_path="skills/memory.py",
                dependencies=["synthetix.memory"],
                permissions=["memory_read", "memory_write", "memory_search"],
                config_schema={
                    "type": "object",
                    "properties": {
                        "tier": {"type": "string", "enum": ["hot", "warm", "cold", "archive"]}
                    }
                },
                default_config={"tier": "warm"},
                tags=["memory", "storage", "core"]
            ),
            Skill(
                skill_id="synthetix.scanner",
                name="Localhost Scanner",
                version="1.0.0",
                skill_type=SkillType.PYTHON,
                scope=SkillScope.GLOBAL,
                description="Scan localhost on Windows and Mint",
                entry_point="synthetix_skills.scanner:execute",
                source_path="skills/scanner.py",
                dependencies=["synthetix.scanner"],
                permissions=["port_scan", "service_detect", "hidden_access"],
                config_schema={
                    "type": "object",
                    "properties": {
                        "machine_id": {"type": "string"},
                        "deep": {"type": "boolean", "default": True},
                        "include_hidden": {"type": "boolean", "default": True}
                    }
                },
                default_config={"deep": True, "include_hidden": True},
                tags=["scanner", "localhost", "security", "core"]
            ),
            Skill(
                skill_id="synthetix.api_generator",
                name="API Generator",
                version="1.0.0",
                skill_type=SkillType.PYTHON,
                scope=SkillScope.GLOBAL,
                description="Generate REST APIs from specifications",
                entry_point="synthetix_skills.api_generator:execute",
                source_path="skills/api_generator.py",
                dependencies=["synthetix.code_gen"],
                permissions=["api_gen", "api_deploy"],
                config_schema={
                    "type": "object",
                    "properties": {
                        "spec": {"type": "object"},
                        "framework": {"type": "string", "enum": ["fastapi", "flask", "express"], "default": "fastapi"}
                    }
                },
                tags=["api", "code-gen", "backend"]
            ),
            Skill(
                skill_id="synthetix.cross_machine",
                name="Cross-Machine Sync",
                version="1.0.0",
                skill_type=SkillType.PYTHON,
                scope=SkillScope.GLOBAL,
                description="Sync files/memory between Windows and Mint",
                entry_point="synthetix_skills.cross_machine:execute",
                source_path="skills/cross_machine.py",
                dependencies=["synthetix.cross_machine"],
                permissions=["sync", "file_transfer", "remote_exec"],
                tags=["sync", "cross-machine", "core"]
            ),
        ]
        
        for skill in builtin:
            self.skills[skill.skill_id] = skill
        
        # Load custom skills from disk
        self._discover_skills()

    # Where the opencode agent keeps its SKILL.md bundles on this machine.
    # The session's own skill list is built from these roots, but the assistant
    # panel read only this manager, which knew ten built-ins and nothing else --
    # so the panel and the agent disagreed about what "installed" means. Each
    # bundle is registered as skill.<folder>; it shows in GET /skills and
    # executes by returning its instructions.
    OPENCODE_BUNDLE_ROOTS = [
        r'C:\Users\User\.config\opencode\skills',
        r'C:\Users\User\airflow_migration_project\.opencode\skills',
    ]
    BUNDLE_SKIP = {'node_modules', '__pycache__', '.git', '.venv'}

    def _discover_skills(self):
        """Discover skills from skills directory"""
        for skill_dir in self._skills_dir.iterdir():
            if not skill_dir.is_dir():
                continue

            skill_file = skill_dir / 'skill.json'
            if skill_file.exists():
                try:
                    with open(skill_file, 'r', encoding='utf-8') as f:
                        data = json.load(f)
                    skill = Skill(**data)
                    self.skills[skill.skill_id] = skill
                except Exception:
                    pass
        self._discover_bundles()

    def _discover_bundles(self):
        """Register every SKILL.md bundle under the configured roots."""
        roots = self.config.get('skills.discovery_roots') or self.OPENCODE_BUNDLE_ROOTS
        for root in roots:
            base = Path(root)
            if not base.is_dir():
                continue
            for md in sorted(base.rglob('SKILL.md')):
                if any(part in self.BUNDLE_SKIP for part in md.parts):
                    continue
                self._register_bundle(md, base.name)
        # Exact bundle directories resolved once from the plugin tree
        # (skills/bundle_roots.json). Walking that tree at every startup is
        # minutes of disk work, so the resolved paths are the cache.
        cache = Path(__file__).parent / 'bundle_roots.json'
        try:
            extra = json.loads(cache.read_text(encoding='utf-8')).get('roots') or []
        except (OSError, ValueError):
            extra = []
        for d in extra:
            md = Path(d) / 'SKILL.md'
            if md.is_file() and not any(part in self.BUNDLE_SKIP for part in md.parts):
                self._register_bundle(md, 'plugin-cache')

    def _register_bundle(self, md: Path, root_tag: str):
        """One SKILL.md -> one skill.<folder> entry, first root wins."""
        folder = md.parent.name
        sid = 'skill.' + folder
        if sid in self.skills:
            # Same bundle name in two roots: keep the first, record the
            # other so nothing is silently lost.
            alt = self.skills[sid].metadata.setdefault('alt_roots', [])
            if str(md.parent) not in alt:
                alt.append(str(md.parent))
            return
        name, desc = self._parse_skill_md(md)
        self.skills[sid] = Skill(
            skill_id=sid,
            name=name or folder,
            version='1.0.0',
            skill_type=SkillType.MARKDOWN,
            scope=SkillScope.GLOBAL,
            description=desc or ('SKILL.md bundle at ' + str(md.parent)),
            entry_point=str(md),
            source_path=str(md),
            dependencies=[],
            permissions=['read'],
            tags=['skill-bundle', root_tag],
            config_schema={},
            default_config={},
            metadata={'root': root_tag, 'dir': str(md.parent)},
        )

    @staticmethod
    def _parse_skill_md(md_path):
        """name/description from the YAML frontmatter, when the file has one."""
        name = desc = ''
        try:
            lines = md_path.read_text(encoding='utf-8', errors='replace').splitlines()
        except OSError:
            return name, desc
        if lines and lines[0].strip() == '---':
            for line in lines[1:]:
                t = line.strip()
                if t == '---':
                    break
                if t.lower().startswith('name:'):
                    name = t.split(':', 1)[1].strip().strip('"\'')
                elif t.lower().startswith('description:'):
                    desc = t.split(':', 1)[1].strip().strip('"\'')
        if not desc:
            for line in lines:
                t = line.strip()
                if t and t != '---' and not t.startswith('#'):
                    desc = t[:200]
                    break
        return name, desc
    
    def list_skills(self) -> List[Dict]:
        """List all skills"""
        with self._lock:
            return [s.to_dict() for s in self.skills.values() if s.enabled]
    
    def get_skill(self, skill_id: str) -> Optional[Skill]:
        """Get skill by ID"""
        return self.skills.get(skill_id)
    
    def install(self, skill_id: str, source: str = None) -> bool:
        """Install a skill"""
        if skill_id in self.skills:
            # Idempotent: a builtin or a discovered SKILL.md bundle is already
            # registered, so the panel's Install button reports the real state
            # (installed) instead of "failed" for something that is there.
            self.skills[skill_id].enabled = True
            return True
        
        if source:
            # Install from source (git, zip, local path)
            pass
        
        # For built-in skills, just enable
        if skill_id in self.skills:
            self.skills[skill_id].enabled = True
            return True
        
        return False
    
    def remove(self, skill_id: str) -> bool:
        """Remove a skill"""
        if skill_id not in self.skills:
            return False
        
        # Unload module if loaded
        if skill_id in self._loaded_modules:
            del self._loaded_modules[skill_id]
        if skill_id in self._skill_functions:
            del self._skill_functions[skill_id]
        
        del self.skills[skill_id]
        return True
    
    def enable(self, skill_id: str) -> bool:
        """Enable a skill"""
        if skill_id in self.skills:
            self.skills[skill_id].enabled = True
            return True
        return False
    
    def disable(self, skill_id: str) -> bool:
        """Disable a skill"""
        if skill_id in self.skills:
            self.skills[skill_id].enabled = False
            # Unload module
            if skill_id in self._loaded_modules:
                del self._loaded_modules[skill_id]
            if skill_id in self._skill_functions:
                del self._skill_functions[skill_id]
            return True
        return False
    
    def compose(self, skill_ids: List[str], name: str) -> str:
        """Compose multiple skills into a new composite skill"""
        composite_id = f"composite.{name.lower().replace(' ', '_')}"
        
        # Verify all skills exist
        for sid in skill_ids:
            if sid not in self.skills:
                raise ValueError(f"Skill not found: {sid}")
        
        # Collect all dependencies
        all_deps = set()
        all_permissions = set()
        for sid in skill_ids:
            skill = self.skills[sid]
            all_deps.update(skill.dependencies)
            all_permissions.update(skill.permissions)
        
        composite = Skill(
            skill_id=composite_id,
            name=name,
            version="1.0.0",
            skill_type=SkillType.COMPOSITE,
            scope=SkillScope.GLOBAL,
            description=f"Composite skill: {', '.join([self.skills[s].name for s in skill_ids])}",
            entry_point="synthetix_skills.composite:execute",
            source_path="skills/composite.py",
            dependencies=list(all_deps) + skill_ids,
            permissions=list(all_permissions),
            # The ordered step list has to live here, not in dependencies:
            # dependencies is the union of the constituents' own transitive
            # deps plus the skill_ids, so it names things that were never
            # composed and is unordered. Executing that as steps would run
            # 'synthetix.models' -- a component, not a skill.
            default_config={"steps": [{"skill_id": s} for s in skill_ids]},
            tags=["composite", "composed"],
        )
        
        self.skills[composite_id] = composite
        return composite_id
    
    def execute(self, skill_id: str, params: Dict[str, Any] = None, 
                context: Dict[str, Any] = None) -> Dict[str, Any]:
        """Execute a skill"""
        skill = self.skills.get(skill_id)
        if not skill:
            return {'error': f'Skill not found: {skill_id}'}
        
        if not skill.enabled:
            return {'error': f'Skill disabled: {skill_id}'}
        
        # Load skill function
        func = self._load_skill_function(skill)
        if not func:
            return {'error': f'Failed to load skill function: {skill_id}'}
        
        # Prepare execution context
        exec_context = {
            'skill': skill,
            'params': params or {},
            'context': context or {},
            'config': {**skill.default_config, **(params or {}).get('config', {})},
            'timestamp': datetime.utcnow().isoformat() + 'Z',
        }
        
        try:
            result = func(exec_context)
            return {'ok': True, 'result': result}
        except Exception as e:
            return {'error': str(e), 'skill': skill_id}
    
    def _load_skill_function(self, skill: Skill) -> Optional[Callable]:
        """Load skill function from entry point"""
        if skill.skill_id in self._skill_functions:
            return self._skill_functions[skill.skill_id]
        
        try:
            # A composite's entry_point is a plain Python function
            # (synthetix_skills.composite:execute) despite its type, so it has
            # to be resolved by the same path as PYTHON. Without this branch
            # it fell through every case, returned None, and compose() produced
            # a skill that could be listed and composed but never executed.
            if skill.skill_type in (SkillType.PYTHON, SkillType.COMPOSITE):
                # Parse entry_point: "module:function"
                if ':' in skill.entry_point:
                    module_name, func_name = skill.entry_point.split(':', 1)
                else:
                    module_name, func_name = skill.entry_point, 'execute'
                
                # Try to import
                if skill.source_path and os.path.exists(skill.source_path):
                    # Load from file
                    spec = importlib.util.spec_from_file_location(module_name, skill.source_path)
                    module = importlib.util.module_from_spec(spec)
                    spec.loader.exec_module(module)
                else:
                    # Try import
                    module = importlib.import_module(module_name)
                
                func = getattr(module, func_name, None)
                if func:
                    self._skill_functions[skill.skill_id] = func
                    return func
            
            elif skill.skill_type in (SkillType.JAVASCRIPT, SkillType.TYPESCRIPT):
                # Would use Node.js to execute
                pass
            
            elif skill.skill_type in (SkillType.POWERSHELL, SkillType.BASH):
                # Would execute script
                pass

            elif skill.skill_type == SkillType.MARKDOWN:
                # A SKILL.md bundle has no code to run: executing it returns
                # its instructions, which is exactly what the panel's Run
                # button should show for a prompt-style skill.
                def _run_md(_ctx, _path=skill.entry_point):
                    p = Path(_path)
                    text = p.read_text(encoding='utf-8', errors='replace')
                    return {'instructions': text[:20000], 'path': str(p),
                            'truncated': len(text) > 20000}
                self._skill_functions[skill.skill_id] = _run_md
                return _run_md
        
        except Exception as e:
            print(f"Failed to load skill {skill.skill_id}: {e}")
        
        return None
    
    def execute_skill(self, skill_id: str, params: Dict = None, context: Dict = None) -> Dict:
        """Execute skill (alias for execute)"""
        return self.execute(skill_id, params, context)
    
    def get_skill_info(self, skill_id: str) -> Optional[Dict]:
        """Get skill info"""
        skill = self.skills.get(skill_id)
        return skill.to_dict() if skill else None
    
    def search_skills(self, query: str) -> List[Dict]:
        """Search skills"""
        query = query.lower()
        results = []
        for skill in self.skills.values():
            if not skill.enabled:
                continue
            if (query in skill.skill_id.lower() or 
                query in skill.name.lower() or
                query in skill.description.lower() or
                any(query in tag.lower() for tag in skill.metadata.get('tags', []))):
                results.append(skill.to_dict())
        return results
    
    def get_skills_by_tag(self, tag: str) -> List[Dict]:
        """Get skills by tag"""
        results = []
        for skill in self.skills.values():
            if skill.enabled and tag in skill.metadata.get('tags', []):
                results.append(skill.to_dict())
        return results
    
    def get_dependencies(self, skill_id: str) -> List[str]:
        """Get skill dependencies"""
        skill = self.skills.get(skill_id)
        return skill.dependencies if skill else []
    
    def check_dependencies(self, skill_id: str) -> Dict[str, Any]:
        """Check if all dependencies are available"""
        skill = self.skills.get(skill_id)
        if not skill:
            return {'ok': False, 'reason': 'Skill not found'}
        
        missing = []
        for dep in skill.dependencies:
            if dep not in self.skills:
                missing.append(dep)
            elif not self.skills[dep].enabled:
                missing.append(f"{dep} (disabled)")
        
        return {
            'ok': len(missing) == 0,
            'missing': missing,
            'total': len(skill.dependencies),
        }


def create_skill_manager(config) -> SynthetixSkillManager:
    """Factory function"""
    return SynthetixSkillManager(config)