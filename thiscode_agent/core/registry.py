"""
SynthetixRegistry — Component registry and discovery
====================================================

Central registry for all components: models, skills, tools, APIs, certifications.
Provides discovery, versioning, and dependency resolution.
"""

import os
import json
import hashlib
import threading
from pathlib import Path
from typing import Dict, Any, Optional, List, Set
from dataclasses import dataclass, field, asdict
from datetime import datetime
from enum import Enum
from collections import defaultdict


class ComponentType(Enum):
    MODEL = "model"
    SKILL = "skill"
    TOOL = "tool"
    API = "api"
    CERTIFICATION = "certification"
    PIPELINE = "pipeline"
    SCRIPT = "script"


class ComponentStatus(Enum):
    REGISTERED = "registered"
    ACTIVE = "active"
    DEPRECATED = "deprecated"
    BROKEN = "broken"


@dataclass
class Component:
    """Registry component entry"""
    component_id: str
    component_type: ComponentType
    name: str
    version: str
    description: str
    source: str  # local, remote, git, registry
    location: str  # file path, URL, git repo
    entry_point: str
    dependencies: List[str] = field(default_factory=list)
    provides: List[str] = field(default_factory=list)
    tags: List[str] = field(default_factory=list)
    status: ComponentStatus = ComponentStatus.REGISTERED
    metadata: Dict[str, Any] = field(default_factory=dict)
    registered_at: str = field(default_factory=lambda: datetime.utcnow().isoformat() + 'Z')
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat() + 'Z')
    checksum: str = ""
    size_bytes: int = 0
    
    def to_dict(self) -> Dict:
        d = asdict(self)
        d['component_type'] = self.component_type.value
        d['status'] = self.status.value
        return d
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'Component':
        data = data.copy()
        data['component_type'] = ComponentType(data['component_type'])
        data['status'] = ComponentStatus(data['status'])
        return cls(**data)


class SynthetixRegistry:
    """Central component registry"""
    
    def __init__(self, registry_path: str = None):
        if registry_path:
            self.registry_path = Path(registry_path)
        else:
            if os.name == 'nt':
                self.registry_path = Path(os.environ.get('APPDATA', '')) / 'Synthetix' / 'registry.json'
            else:
                self.registry_path = Path.home() / '.config' / 'synthetix' / 'registry.json'
        
        self.registry_path.parent.mkdir(parents=True, exist_ok=True)
        self._components: Dict[str, Component] = {}
        self._type_index: Dict[ComponentType, Set[str]] = defaultdict(set)
        self._tag_index: Dict[str, Set[str]] = defaultdict(set)
        self._lock = threading.RLock()
        self._load()
    
    def _load(self):
        """Load registry from file"""
        if self.registry_path.exists():
            try:
                with open(self.registry_path, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                
                for comp_data in data.get('components', []):
                    comp = Component.from_dict(comp_data)
                    self._register_internal(comp)
            except Exception as e:
                print(f"Registry load error: {e}")
    
    def _save(self):
        """Save registry to file"""
        with self._lock:
            data = {
                'version': '2.0.0',
                'updated': datetime.utcnow().isoformat() + 'Z',
                'components': [c.to_dict() for c in self._components.values()]
            }
            tmp_path = self.registry_path.with_suffix('.tmp')
            with open(tmp_path, 'w', encoding='utf-8') as f:
                json.dump(data, f, indent=2, ensure_ascii=False)
            tmp_path.replace(self.registry_path)
    
    def _register_internal(self, component: Component):
        """Internal register without saving"""
        self._components[component.component_id] = component
        self._type_index[component.component_type].add(component.component_id)
        for tag in component.tags:
            self._tag_index[tag].add(component.component_id)
    
    def _compute_checksum(self, location: str) -> str:
        """Compute file checksum"""
        try:
            if os.path.exists(location):
                sha256 = hashlib.sha256()
                with open(location, 'rb') as f:
                    for chunk in iter(lambda: f.read(8192), b''):
                        sha256.update(chunk)
                return sha256.hexdigest()
        except Exception:
            pass
        return ""
    
    def register(self, component: Component) -> bool:
        """Register a new component"""
        with self._lock:
            # Compute checksum
            component.checksum = self._compute_checksum(component.location)
            component.size_bytes = os.path.getsize(component.location) if os.path.exists(component.location) else 0
            component.updated_at = datetime.utcnow().isoformat() + 'Z'
            
            # Check for conflicts
            if component.component_id in self._components:
                existing = self._components[component.component_id]
                if existing.checksum == component.checksum:
                    return True  # Already registered, same content
                # Version conflict - create new version
                component.component_id = f"{component.component_id}-v{component.version}"
            
            self._register_internal(component)
            self._save()
            return True
    
    def unregister(self, component_id: str) -> bool:
        """Unregister a component"""
        with self._lock:
            if component_id not in self._components:
                return False
            component = self._components[component_id]
            self._type_index[component.component_type].discard(component_id)
            for tag in component.tags:
                self._tag_index[tag].discard(component_id)
            del self._components[component_id]
            self._save()
            return True
    
    def get(self, component_id: str) -> Optional[Component]:
        """Get component by ID"""
        return self._components.get(component_id)
    
    def list_components(self, component_type: ComponentType = None, 
                       status: ComponentStatus = None,
                       tags: List[str] = None) -> List[Component]:
        """List components with filters"""
        with self._lock:
            results = list(self._components.values())
            
            if component_type:
                results = [c for c in results if c.component_type == component_type]
            if status:
                results = [c for c in results if c.status == status]
            if tags:
                results = [c for c in results if any(t in c.tags for t in tags)]
            
            return results
    
    def search(self, query: str, component_type: ComponentType = None) -> List[Component]:
        """Search components by name/description/tags"""
        query = query.lower()
        results = []
        for comp in self._components.values():
            if component_type and comp.component_type != component_type:
                continue
            if (query in comp.name.lower() or 
                query in comp.description.lower() or
                query in comp.component_id.lower() or
                any(query in tag.lower() for tag in comp.tags)):
                results.append(comp)
        return results
    
    def get_by_tag(self, tag: str) -> List[Component]:
        """Get components by tag"""
        ids = self._tag_index.get(tag, set())
        return [self._components[cid] for cid in ids if cid in self._components]
    
    def resolve_dependencies(self, component_id: str) -> List[Component]:
        """Resolve all dependencies for a component"""
        component = self._components.get(component_id)
        if not component:
            return []
        
        resolved = []
        visited = set()
        
        def resolve(dep_id: str):
            if dep_id in visited:
                return
            visited.add(dep_id)
            dep = self._components.get(dep_id)
            if dep:
                resolved.append(dep)
                for d in dep.dependencies:
                    resolve(d)
        
        for dep_id in component.dependencies:
            resolve(dep_id)
        
        return resolved
    
    def check_compatibility(self, component_id: str) -> Dict[str, Any]:
        """Check if component is compatible with current system"""
        component = self._components.get(component_id)
        if not component:
            return {'compatible': False, 'reason': 'Component not found'}
        
        issues = []
        for dep_id in component.dependencies:
            dep = self._components.get(dep_id)
            if not dep:
                issues.append(f"Missing dependency: {dep_id}")
            elif dep.status == ComponentStatus.BROKEN:
                issues.append(f"Broken dependency: {dep_id}")
            elif dep.status == ComponentStatus.DEPRECATED:
                issues.append(f"Deprecated dependency: {dep_id}")
        
        return {
            'compatible': len(issues) == 0,
            'issues': issues,
            'dependencies': component.dependencies,
        }
    
    def auto_discover(self, scan_paths: List[str] = None) -> int:
        """Auto-discover components from filesystem"""
        if scan_paths is None:
            # Default scan paths
            scan_paths = [
                str(Path(__file__).parent.parent.parent / 'skills'),
                str(Path(__file__).parent.parent.parent / 'models'),
                str(Path(__file__).parent.parent.parent / 'tools'),
            ]
        
        discovered = 0
        for scan_path in scan_paths:
            path = Path(scan_path)
            if not path.exists():
                continue
            
            for item in path.rglob('*'):
                if item.is_file() and item.suffix in ('.py', '.js', '.ts', '.ps1', '.sh'):
                    # Try to parse as component
                    comp = self._parse_component_file(item)
                    if comp:
                        self.register(comp)
                        discovered += 1
        
        return discovered
    
    def _parse_component_file(self, filepath: Path) -> Optional[Component]:
        """Parse a file to extract component metadata"""
        try:
            content = filepath.read_text(encoding='utf-8')
            
            # Look for component markers
            # Python: # @component decorator or __component__ dict
            # JS/TS: // @component or export const component
            
            if filepath.suffix == '.py':
                import ast
                tree = ast.parse(content)
                for node in ast.walk(tree):
                    if isinstance(node, ast.ClassDef):
                        for decorator in node.decorator_list:
                            if isinstance(decorator, ast.Name) and decorator.id == 'component':
                                # Found @component decorator
                                return self._create_component_from_class(node, filepath)
                    elif isinstance(node, ast.Assign):
                        for target in node.targets:
                            if isinstance(target, ast.Name) and target.id == '__component__':
                                # Found __component__ = {...}
                                if isinstance(node.value, ast.Dict):
                                    return self._create_component_from_dict(node.value, filepath)
        
        except Exception:
            pass
        return None
    
    def _create_component_from_class(self, node: 'ast.ClassDef', filepath: Path) -> Component:
        """Create component from class with @component decorator"""
        comp_type = ComponentType.SKILL
        for base in node.bases:
            if isinstance(base, ast.Name):
                if 'model' in base.id.lower():
                    comp_type = ComponentType.MODEL
                elif 'tool' in base.id.lower():
                    comp_type = ComponentType.TOOL
        
        return Component(
            component_id=f"{filepath.stem}.{node.name}",
            component_type=comp_type,
            name=node.name,
            version="1.0.0",
            description=ast.get_docstring(node) or "",
            source="local",
            location=str(filepath),
            entry_point=f"{filepath.stem}.{node.name}",
            tags=[filepath.parent.name, filepath.suffix[1:]],
        )
    
    def _create_component_from_dict(self, dict_node: 'ast.Dict', filepath: Path) -> Component:
        """Create component from __component__ dict"""
        data = {}
        for key, value in zip(dict_node.keys, dict_node.values):
            if isinstance(key, ast.Constant) and isinstance(value, ast.Constant):
                data[key.value] = value.value
        
        return Component(
            component_id=data.get('id', filepath.stem),
            component_type=ComponentType(data.get('type', 'skill')),
            name=data.get('name', filepath.stem),
            version=data.get('version', '1.0.0'),
            description=data.get('description', ''),
            source="local",
            location=str(filepath),
            entry_point=data.get('entry', filepath.stem),
            dependencies=data.get('dependencies', []),
            tags=data.get('tags', []),
        )
    
    def export_registry(self, output_path: str) -> bool:
        """Export registry to file"""
        try:
            data = {
                'version': '2.0.0',
                'exported': datetime.utcnow().isoformat() + 'Z',
                'components': [c.to_dict() for c in self._components.values()]
            }
            with open(output_path, 'w', encoding='utf-8') as f:
                json.dump(data, f, indent=2, ensure_ascii=False)
            return True
        except Exception:
            return False
    
    def import_registry(self, input_path: str) -> int:
        """Import registry from file"""
        try:
            with open(input_path, 'r', encoding='utf-8') as f:
                data = json.load(f)
            
            imported = 0
            for comp_data in data.get('components', []):
                comp = Component.from_dict(comp_data)
                self.register(comp)
                imported += 1
            
            return imported
        except Exception:
            return 0
    
    def get_stats(self) -> Dict[str, Any]:
        """Get registry statistics"""
        with self._lock:
            by_type = defaultdict(int)
            by_status = defaultdict(int)
            for comp in self._components.values():
                by_type[comp.component_type.value] += 1
                by_status[comp.status.value] += 1
            
            return {
                'total_components': len(self._components),
                'by_type': dict(by_type),
                'by_status': dict(by_status),
                'tags': len(self._tag_index),
                'registry_path': str(self.registry_path),
                'registry_size': self.registry_path.stat().st_size if self.registry_path.exists() else 0,
            }


def create_registry(registry_path: str = None) -> SynthetixRegistry:
    """Factory function"""
    return SynthetixRegistry(registry_path)