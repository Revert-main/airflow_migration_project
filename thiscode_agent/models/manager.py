"""
SynthetixModelManager — Model management system
================================================

Handles local and remote models:
- Free models (opencode, huggingface, etc.)
- Paid models (Anthropic, OpenAI, Google, etc.)
- Local models (llama.cpp, ollama, etc.)
- Model discovery, installation, and calling
"""

import os
import json
import shutil
import subprocess
import threading
import time
import requests
from pathlib import Path
from typing import Dict, Any, Optional, List
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from collections import defaultdict


class ModelProvider(Enum):
    OPENCODE = "opencode"
    ANTHROPIC = "anthropic"
    OPENAI = "openai"
    GOOGLE = "google"
    HUGGINGFACE = "huggingface"
    OLLAMA = "ollama"
    LLAMA_CPP = "llama_cpp"
    LM_STUDIO = "lm_studio"
    CUSTOM = "custom"


class ModelTier(Enum):
    FREE = "free"
    PAID = "paid"
    LOCAL = "local"


@dataclass
class Model:
    """Model definition"""
    model_id: str
    provider: ModelProvider
    name: str
    endpoint: str
    api_key_env: str
    context_window: int
    max_output: int
    supports_tools: bool
    supports_vision: bool
    supports_audio: bool
    tier: ModelTier
    capabilities: List[str]
    enabled: bool = True
    priority: int = 0
    installed: bool = False
    install_path: str = ""
    metadata: Dict[str, Any] = field(default_factory=dict)

    def __post_init__(self):
        # A dataclass does not enforce its annotations: provider='opencode'
        # (a plain str, which is what JSON carries) constructed fine and then
        # raised AttributeError on .value inside to_dict(), which took
        # GET /models down after any install through the API. Coerce here so
        # every construction path -- JSON, dict, direct -- ends up the same.
        self.provider = self._coerce(ModelProvider, self.provider, 'provider')
        self.tier = self._coerce(ModelTier, self.tier, 'tier')

    @staticmethod
    def _coerce(enum_cls, value, field_name):
        if isinstance(value, enum_cls):
            return value
        try:
            return enum_cls(str(value))
        except ValueError:
            allowed = ', '.join(e.value for e in enum_cls)
            raise ValueError(
                'invalid %s %r (expected one of: %s)' % (field_name, value, allowed))

    def to_dict(self) -> Dict:
        d = {
            'model_id': self.model_id,
            'provider': self.provider.value,
            'name': self.name,
            'endpoint': self.endpoint,
            'api_key_env': self.api_key_env,
            'context_window': self.context_window,
            'max_output': self.max_output,
            'supports_tools': self.supports_tools,
            'supports_vision': self.supports_vision,
            'supports_audio': self.supports_audio,
            'tier': self.tier.value,
            'capabilities': self.capabilities,
            'enabled': self.enabled,
            'priority': self.priority,
            'installed': self.installed,
            'install_path': self.install_path,
            'metadata': self.metadata,
        }
        return d


class SynthetixModelManager:
    """Manages all models"""
    
    def __init__(self, config):
        self.config = config
        self.models: Dict[str, Model] = {}
        self._lock = threading.RLock()
        self._load_models()
    
    def _load_models(self):
        """Load model definitions"""
        # Built-in free models from opencode
        free_models = [
            Model(
                model_id="opencode/longcat-2.5-preview-free",
                provider=ModelProvider.OPENCODE,
                name="LongCat 2.5 Preview",
                endpoint="https://opencode.ai/api",
                api_key_env="OPENCODE_API_KEY",
                context_window=2000000,
                max_output=32000,
                supports_tools=True,
                supports_vision=False,
                supports_audio=False,
                tier=ModelTier.FREE,
                capabilities=["code", "chat", "reasoning"],
                priority=100
            ),
            Model(
                model_id="opencode/mimo-v2.6-flash-free",
                provider=ModelProvider.OPENCODE,
                name="Mimo v2.6 Flash",
                endpoint="https://opencode.ai/api",
                api_key_env="OPENCODE_API_KEY",
                # 1000000 is the owner's number (set 2026-11-24), not the 2000000
                # placeholder the other free models still carry: every free entry
                # was written with the same copy-paste 2000000, so it documents
                # nothing. The UI prints this as ctx= (web_ui/index.html:5413).
                context_window=1000000,
                max_output=32000,
                supports_tools=True,
                supports_vision=True,
                supports_audio=True,
                tier=ModelTier.FREE,
                capabilities=["code", "chat", "vision", "audio"],
                priority=90
            ),
            Model(
                model_id="opencode/exo-free",
                provider=ModelProvider.OPENCODE,
                name="Exo Free",
                endpoint="https://opencode.ai/api",
                api_key_env="OPENCODE_API_KEY",
                context_window=2000000,
                max_output=32000,
                supports_tools=True,
                supports_vision=False,
                supports_audio=False,
                tier=ModelTier.FREE,
                capabilities=["code", "chat"],
                priority=80
            ),
            Model(
                model_id="opencode/space-bunny-free",
                provider=ModelProvider.OPENCODE,
                name="Space Bunny",
                endpoint="https://opencode.ai/api",
                api_key_env="OPENCODE_API_KEY",
                context_window=2000000,
                max_output=32000,
                supports_tools=True,
                supports_vision=False,
                supports_audio=False,
                tier=ModelTier.FREE,
                capabilities=["code", "chat"],
                priority=70
            ),
            Model(
                model_id="opencode/ling-3.1-flash-free",
                provider=ModelProvider.OPENCODE,
                name="Ling 3.1 Flash",
                endpoint="https://opencode.ai/api",
                api_key_env="OPENCODE_API_KEY",
                context_window=2000000,
                max_output=32000,
                supports_tools=True,
                supports_vision=False,
                supports_audio=False,
                tier=ModelTier.FREE,
                capabilities=["code", "chat"],
                priority=60
            ),
        ]
        
        # Local models
        local_models = [
            Model(
                model_id="llama_cpp/e2e-qwen",
                provider=ModelProvider.LLAMA_CPP,
                name="E2E Qwen3.5 2B (local)",
                endpoint="http://127.0.0.1:8081/v1",
                api_key_env="NOT_NEEDED",
                context_window=49152,
                max_output=8192,
                supports_tools=True,
                supports_vision=False,
                supports_audio=False,
                tier=ModelTier.LOCAL,
                capabilities=["code", "chat", "tools", "local"],
                installed=True,
                priority=60
            ),
            Model(
                model_id="llama_cpp/thisgood-v4-koa",
                provider=ModelProvider.LLAMA_CPP,
                name="ThisGood v4 Koa",
                endpoint="http://127.0.0.1:8081/v1",
                api_key_env="NOT_NEEDED",
                context_window=4096,
                max_output=2048,
                supports_tools=True,
                supports_vision=False,
                supports_audio=False,
                tier=ModelTier.LOCAL,
                capabilities=["code", "chat", "local"],
                installed=True,
                install_path=r"D:\thisgood\models\thisgood-v4-koa.gguf",
                priority=50
            ),
        ]
        
        # Register all
        for model in free_models + local_models:
            self.models[model.model_id] = model

        # The built-in opencode ids above were written on 2026-11-24 and went
        # stale: /assistant kept offering models the gateway no longer serves,
        # while the model that does answer (tidepool) was nowhere in the list.
        # Ask the bridge for the gateway's live catalogue and replace only the
        # opencode entries. The static list stays as the offline fallback.
        gateway_ids = self._gateway_model_ids()
        if gateway_ids:
            for mid in list(self.models):
                m = self.models[mid]
                if m.provider == ModelProvider.OPENCODE and mid not in gateway_ids:
                    del self.models[mid]
            for index, mid in enumerate(gateway_ids):
                if mid not in self.models:
                    self.models[mid] = self._gateway_model(mid, index)

        # Load custom models from config
        custom = self.config.get('models', {})
        for mid, mdata in custom.items():
            if mid not in self.models:
                self.models[mid] = Model(**mdata)
    
    def list_models(self, provider: str = None, tier: str = None) -> List[Dict]:
        """List available models"""
        with self._lock:
            results = []
            for model in self.models.values():
                if provider and model.provider.value != provider:
                    continue
                if tier and model.tier.value != tier:
                    continue
                if not model.enabled:
                    continue
                results.append(model.to_dict())
            
            # Sort by priority
            results.sort(key=lambda x: x.get('priority', 0), reverse=True)
            return results
    
    def get_model(self, model_id: str) -> Optional[Model]:
        """Get model by ID"""
        return self.models.get(model_id)
    
    @staticmethod
    def _bridge_path():
        """Find the Node adapter that owns the one working opencode path."""
        candidates = []
        env = os.environ.get('OPENCODE_BRIDGE')
        if env:
            candidates.append(Path(env))
        candidates.append(Path(__file__).resolve().parents[2] /
                          'chocolate_server' / 'whatisthis' / 'bridge_call.cjs')
        # The watchdog historically launched wtagent from D:\\part2; keep the
        # project copy reachable from that layout too.
        candidates.append(Path(r'C:\Users\User\airflow_migration_project') /
                          'chocolate_server' / 'whatisthis' / 'bridge_call.cjs')
        for p in candidates:
            try:
                if p.exists():
                    return p
            except OSError:
                continue
        return None

    @staticmethod
    def _node_bin():
        env = os.environ.get('NODE_BIN')
        if env:
            return env
        found = shutil.which('node')
        if found:
            return found
        for p in (r'C:\Program Files\nodejs\node.exe',
                  r'C:\Program Files (x86)\nodejs\node.exe'):
            if os.path.exists(p):
                return p
        return 'node'

    def _run_bridge(self, payload=None, list_mode=False, timeout=150, route_mode=False):
        bridge = self._bridge_path()
        if not bridge:
            return None
        cmd = [self._node_bin(), str(bridge)]
        if list_mode:
            cmd.append('--list')
        elif route_mode:
            cmd.append('--route')
        try:
            p = subprocess.run(
                cmd,
                input=None if (list_mode or route_mode) else json.dumps(payload or {}),
                capture_output=True, text=True, encoding='utf-8',
                errors='replace', timeout=timeout,
            )
        except Exception as e:
            return {'ok': False, 'error': 'opencode bridge failed: %s' % e}
        if p.returncode != 0:
            return {'ok': False,
                    'error': 'opencode bridge exit %s: %s' % (
                        p.returncode, (p.stderr or '').strip()[:300])}
        try:
            return json.loads((p.stdout or '').strip())
        except Exception as e:
            return {'ok': False, 'error': 'opencode bridge bad JSON: %s' % e}

    def route_model(self) -> Dict[str, Any]:
        """Auto-connect the chat to the model that can actually answer now.

        The choice is made in bridge_call.cjs --route from the live gateway
        catalogue and the already-verified CLI fallback chain. No caller input
        is accepted, so no model id, URL, path, command or secret can be
        injected. Cached briefly because the chat polls status every 15s; a
        stale route is still labelled with its own timestamp.
        """
        now = time.time()
        cached = getattr(self, '_route_cache', None)
        if cached and now - cached[0] < 300:
            return cached[1]
        r = self._run_bridge(route_mode=True, timeout=60)
        if not r:
            result = {'ok': False, 'error': 'opencode bridge is not installed on this machine',
                      'model': None, 'via': 'none'}
        elif not r.get('ok'):
            result = {'ok': False, 'error': str(r.get('error') or 'route failed'),
                      'model': None, 'via': 'none'}
        else:
            result = {
                'ok': True,
                'model': r.get('model') or None,
                'requested': r.get('requested') or '',
                'via': r.get('via') or 'gateway',
                'reason': r.get('reason') or '',
                'cli_available': bool(r.get('cli_available')),
                'candidates': list(r.get('candidates') or []),
                'gateway_models': list(r.get('gateway_models') or []),
                'preference': r.get('preference') or '',
                'at': r.get('at'),
                'note': r.get('note') or '',
            }
        self._route_cache = (now, result)
        return result

    def _gateway_model_ids(self):
        r = self._run_bridge(list_mode=True, timeout=60)
        if not r or not r.get('ok'):
            return []
        ids = []
        for mid in r.get('models', []):
            mid = str(mid).strip()
            # Only ids this manager knows how to call. Provider-prefixed
            # entries outside the opencode namespace need their own path.
            if mid.startswith('opencode/') and mid not in ids:
                ids.append(mid)
        return ids

    @staticmethod
    def _gateway_model(model_id, index):
        label = model_id.split('/', 1)[-1]
        name = label.replace('-', ' ').replace('.', ' ').title()
        return Model(
            model_id=model_id,
            provider=ModelProvider.OPENCODE,
            name=name,
            endpoint='local opencode gateway :4096',
            api_key_env='NOT_NEEDED',
            context_window=1048576,
            max_output=32000,
            supports_tools=True,
            supports_vision=False,
            supports_audio=False,
            tier=ModelTier.FREE,
            capabilities=['code', 'chat'],
            priority=1000 - index,
            metadata={'source': 'gateway'},
        )

    @staticmethod
    def _join_url(endpoint: str, path: str) -> str:
        """Append path to endpoint without producing a doubled prefix.

        Endpoints are stored two ways: a bare origin, and an origin that
        already carries the API prefix (install_model() writes
        `https://opencode.ai/api`). A blind f-string therefore built
        `https://opencode.ai/api/api/chat` and every opencode model came
        back 404. Compare whole segments, not characters, so an endpoint
        that already ends in the prefix is not given it twice.
        """
        ep = endpoint.rstrip('/')
        p = path if path.startswith('/') else '/' + path
        seg_end = p.find('/', 1)
        seg = p if seg_end < 0 else p[:seg_end]
        if ep.endswith(seg):
            return ep + p[len(seg):]
        return ep + p

    def call(self, model_id: str, messages: List[Dict], **kwargs) -> Dict:
        """Call a model"""
        model = self.models.get(model_id)
        if not model:
            return {'error': f'Model not found: {model_id}'}
        
        if not model.enabled:
            return {'error': f'Model disabled: {model_id}'}
        
        # Route to appropriate provider
        if model.provider == ModelProvider.OPENCODE:
            return self._call_opencode(model, messages, **kwargs)
        elif model.provider == ModelProvider.LLAMA_CPP:
            return self._call_llama_cpp(model, messages, **kwargs)
        elif model.provider == ModelProvider.OLLAMA:
            return self._call_ollama(model, messages, **kwargs)
        elif model.provider == ModelProvider.ANTHROPIC:
            return self._call_anthropic(model, messages, **kwargs)
        elif model.provider == ModelProvider.OPENAI:
            return self._call_openai(model, messages, **kwargs)
        elif model.provider == ModelProvider.GOOGLE:
            return self._call_google(model, messages, **kwargs)
        else:
            return {'error': f'Unsupported provider: {model.provider.value}'}
    
    def _call_opencode(self, model: Model, messages: List[Dict], **kwargs) -> Dict:
        """Ask opencode through the local gateway bridge.

        The old code POSTed to https://opencode.ai/api/api/chat with a public
        bearer key: the portal saw 405 and /assistant never got an answer. The
        bridge hands the same messages to brain.askOpencode(), which uses the
        gateway on :4096 (the portal's own opencode) and only falls back to the
        CLI when no gateway is listening. Returning `content` matches what the
        page's extractText() already understands.
        """
        lang = kwargs.get('language')
        payload = {
            'model': model.model_id,
            'messages': messages,
            'max_tokens': kwargs.get('max_tokens', model.max_output),
            'temperature': kwargs.get('temperature', 0.7),
            'timeout': int(kwargs.get('timeout', 600) or 600) * 1000,
            # Allowlisted by the bridge; the instruction text stays in brain.cjs.
            'language': lang if lang in ('th', 'en', 'auto') else 'auto',
            # Owner identity of the chat turn (the /assistant connection key).
            # Bookkeeping only: it never selects a model or enters the prompt.
            'owner': str(kwargs.get('owner') or ''),
        }
        r = self._run_bridge(payload, timeout=int(kwargs.get('timeout', 600) or 600) + 40)
        if r is None:
            return {'error': 'opencode bridge is not installed on this machine'}
        if r.get('error'):
            return {
                'error': str(r['error']),
                'model': r.get('model') or model.model_id,
                'requested': r.get('requested') or model.model_id,
                'tried': r.get('tried', []),
            }
        # Carry requested-vs-actual reporting from the bridge. The page must
        # say which model really answered when a free-tier fallback fires;
        # dropping these fields here made /models/call credit the requested id.
        return {
            'content': r.get('content', ''),
            'model': r.get('model') or model.model_id,
            'requested': r.get('requested') or model.model_id,
            'fallback': bool(r.get('fallback', False)),
            'tried': r.get('tried', []),
            'ok': r.get('ok', True),
            'via': r.get('via', 'opencode'),
        }
    
    def _call_llama_cpp(self, model: Model, messages: List[Dict], **kwargs) -> Dict:
        """Call local llama.cpp server"""
        url = f"{model.endpoint}/chat/completions"
        
        payload = {
            'model': model.model_id,
            'messages': messages,
            'max_tokens': kwargs.get('max_tokens', model.max_output),
            'temperature': kwargs.get('temperature', 0.7),
            'stream': kwargs.get('stream', False),
        }
        
        try:
            resp = requests.post(url, json=payload, timeout=kwargs.get('timeout', 120))
            resp.raise_for_status()
            return resp.json()
        except Exception as e:
            return {'error': str(e)}
    
    def _call_ollama(self, model: Model, messages: List[Dict], **kwargs) -> Dict:
        """Call ollama"""
        url = self._join_url(model.endpoint, '/api/chat')
        
        payload = {
            'model': model.model_id,
            'messages': messages,
            'stream': kwargs.get('stream', False),
            'options': {
                'num_predict': kwargs.get('max_tokens', model.max_output),
                'temperature': kwargs.get('temperature', 0.7),
            }
        }
        
        try:
            resp = requests.post(url, json=payload, timeout=kwargs.get('timeout', 120))
            resp.raise_for_status()
            return resp.json()
        except Exception as e:
            return {'error': str(e)}
    
    def _call_anthropic(self, model: Model, messages: List[Dict], **kwargs) -> Dict:
        """Call Anthropic API"""
        api_key = os.environ.get(model.api_key_env)
        if not api_key:
            return {'error': f'API key not set: {model.api_key_env}'}
        
        # Convert messages format
        system = None
        anthro_messages = []
        for msg in messages:
            if msg['role'] == 'system':
                system = msg['content']
            else:
                anthro_messages.append(msg)
        
        url = f"{model.endpoint}/v1/messages"
        headers = {
            'Content-Type': 'application/json',
            'x-api-key': api_key,
            'anthropic-version': '2023-06-01',
        }
        
        payload = {
            'model': model.model_id,
            'messages': anthro_messages,
            'max_tokens': kwargs.get('max_tokens', model.max_output),
            'temperature': kwargs.get('temperature', 0.7),
        }
        if system:
            payload['system'] = system
        
        try:
            resp = requests.post(url, json=payload, headers=headers, timeout=kwargs.get('timeout', 120))
            resp.raise_for_status()
            return resp.json()
        except Exception as e:
            return {'error': str(e)}
    
    def _call_openai(self, model: Model, messages: List[Dict], **kwargs) -> Dict:
        """Call OpenAI API"""
        api_key = os.environ.get(model.api_key_env)
        if not api_key:
            return {'error': f'API key not set: {model.api_key_env}'}
        
        url = f"{model.endpoint}/v1/chat/completions"
        headers = {
            'Content-Type': 'application/json',
            'Authorization': f'Bearer {api_key}',
        }
        
        payload = {
            'model': model.model_id,
            'messages': messages,
            'max_tokens': kwargs.get('max_tokens', model.max_output),
            'temperature': kwargs.get('temperature', 0.7),
            'stream': kwargs.get('stream', False),
        }
        
        try:
            resp = requests.post(url, json=payload, headers=headers, timeout=kwargs.get('timeout', 120))
            resp.raise_for_status()
            return resp.json()
        except Exception as e:
            return {'error': str(e)}
    
    def _call_google(self, model: Model, messages: List[Dict], **kwargs) -> Dict:
        """Call Google API"""
        api_key = os.environ.get(model.api_key_env)
        if not api_key:
            return {'error': f'API key not set: {model.api_key_env}'}
        
        url = f"{model.endpoint}/v1/models/{model.model_id}:generateContent?key={api_key}"
        
        # Convert messages
        contents = []
        for msg in messages:
            role = 'user' if msg['role'] == 'user' else 'model'
            contents.append({'role': role, 'parts': [{'text': msg['content']}]})
        
        payload = {
            'contents': contents,
            'generationConfig': {
                'maxOutputTokens': kwargs.get('max_tokens', model.max_output),
                'temperature': kwargs.get('temperature', 0.7),
            }
        }
        
        try:
            resp = requests.post(url, json=payload, timeout=kwargs.get('timeout', 120))
            resp.raise_for_status()
            return resp.json()
        except Exception as e:
            return {'error': str(e)}
    
    def install(self, model_spec: Dict) -> bool:
        """Install a new model.

        A malformed spec is a client mistake, so it raises ValueError and the
        API route turns that into 400. Letting Model() raise TypeError through
        produced a 500 that looked like a server fault.
        """
        model_id = model_spec.get('model_id')
        if not model_id:
            raise ValueError('model_spec.model_id is required')

        if model_id in self.models:
            return False  # Already exists

        try:
            model = Model(**model_spec)
        except TypeError as err:
            # e.g. an unexpected key such as "id" alongside "model_id"
            raise ValueError('bad model_spec: %s' % err)

        self.models[model_id] = model
        return True
    
    def remove(self, model_id: str) -> bool:
        """Remove a model"""
        if model_id not in self.models:
            return False
        del self.models[model_id]
        return True
    
    def enable(self, model_id: str) -> bool:
        """Enable a model"""
        if model_id in self.models:
            self.models[model_id].enabled = True
            return True
        return False
    
    def disable(self, model_id: str) -> bool:
        """Disable a model"""
        if model_id in self.models:
            self.models[model_id].enabled = False
            return True
        return False
    
    def get_model_info(self, model_id: str) -> Optional[Dict]:
        """Get model info"""
        model = self.models.get(model_id)
        return model.to_dict() if model else None
    
    def search_models(self, query: str) -> List[Dict]:
        """Search models"""
        query = query.lower()
        results = []
        for model in self.models.values():
            if (query in model.model_id.lower() or 
                query in model.name.lower() or
                any(query in cap.lower() for cap in model.capabilities)):
                results.append(model.to_dict())
        return results


def create_model_manager(config) -> SynthetixModelManager:
    """Factory function"""
    return SynthetixModelManager(config)