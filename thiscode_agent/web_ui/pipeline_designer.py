"""
SynthetixPipelineDesigner — 3ds-Max-style node graph -> Airflow DAG codegen
============================================================================

A pipeline is JSON:
{
  "pipeline_id": "pl-xxxx",
  "name": "my_pipeline",
  "nodes": [{"id","type","label","config","x","y"}],
  "edges": [{"from","to"}],
  "created": "...", "updated": "..."
}

Node types: source, transform, condition, branch, task, sensor, subdag,
            model, skill, script, output.

Storage: memory_root/synthetix/pipelines/*.json
The generated DAG targets Airflow 3 (schedule=, airflow.sdk.Param,
providers.standard operators) like the rest of this box.
"""

import json
import time
import uuid
import threading
from pathlib import Path
from typing import Dict, Any, Optional, List
from datetime import datetime

try:
    from ..core.config import SynthetixConfig
except ImportError:
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    from core.config import SynthetixConfig


NODE_TYPES = ['source', 'transform', 'condition', 'branch', 'task', 'sensor',
              'subdag', 'model', 'skill', 'script', 'output']


class SynthetixPipelineDesigner:
    """Node graph editor backend: create/load/save pipelines, generate DAGs"""

    def __init__(self, config: SynthetixConfig, agent=None):
        self.config = config
        self.agent = agent
        self._lock = threading.RLock()
        self.root = self._store_root()

    # ------------------------------------------------------------------ store
    def _store_root(self) -> Path:
        machine = getattr(self.config, 'primary_machine', None)
        base = machine.memory_root if machine else str(Path.home() / 'synthetix_memory')
        return Path(base) / 'synthetix' / 'pipelines'

    def _path(self, pipeline_id: str) -> Path:
        safe = ''.join(c if c.isalnum() or c in '-_' else '_' for c in pipeline_id)
        return self.root / f'{safe}.json'

    # ------------------------------------------------------------------- crud
    def create(self, name: str, nodes: List[Dict] = None,
               edges: List[Dict] = None) -> str:
        self.root.mkdir(parents=True, exist_ok=True)
        pipeline_id = 'pl-' + uuid.uuid4().hex[:10]
        doc = {
            'pipeline_id': pipeline_id,
            'name': name or pipeline_id,
            'nodes': nodes or [],
            'edges': edges or [],
            'created': datetime.utcnow().isoformat() + 'Z',
            'updated': datetime.utcnow().isoformat() + 'Z',
        }
        with self._lock:
            self._path(pipeline_id).write_text(
                json.dumps(doc, ensure_ascii=False, indent=2), encoding='utf-8')
        return pipeline_id

    def save(self, pipeline_id: str, nodes: List[Dict], edges: List[Dict]) -> Dict:
        with self._lock:
            doc = self.load(pipeline_id) or {
                'pipeline_id': pipeline_id,
                'name': pipeline_id,
                'created': datetime.utcnow().isoformat() + 'Z',
            }
            doc['nodes'] = nodes
            doc['edges'] = edges
            doc['updated'] = datetime.utcnow().isoformat() + 'Z'
            err = self.validate(nodes, edges)
            doc['validation'] = err
            self.root.mkdir(parents=True, exist_ok=True)
            self._path(pipeline_id).write_text(
                json.dumps(doc, ensure_ascii=False, indent=2), encoding='utf-8')
            return doc

    def load(self, pipeline_id: str) -> Optional[Dict]:
        p = self._path(pipeline_id)
        if not p.exists():
            return None
        try:
            return json.loads(p.read_text(encoding='utf-8'))
        except Exception:
            return None

    def list(self) -> List[Dict]:
        out = []
        if self.root.exists():
            for f in sorted(self.root.glob('*.json')):
                try:
                    d = json.loads(f.read_text(encoding='utf-8'))
                    out.append({
                        'pipeline_id': d.get('pipeline_id'),
                        'name': d.get('name'),
                        'nodes': len(d.get('nodes', [])),
                        'edges': len(d.get('edges', [])),
                        'updated': d.get('updated'),
                    })
                except Exception:
                    continue
        return out

    def delete(self, pipeline_id: str) -> bool:
        p = self._path(pipeline_id)
        if p.exists():
            p.unlink()
            return True
        return False

    # -------------------------------------------------------------- validation
    def validate(self, nodes: List[Dict], edges: List[Dict]) -> List[str]:
        errors = []
        ids = [n.get('id') for n in nodes]
        if len(ids) != len(set(ids)):
            errors.append('duplicate node ids')
        for n in nodes:
            if n.get('type') not in NODE_TYPES:
                errors.append(f"node {n.get('id')}: unknown type {n.get('type')}")
        for e in edges:
            if e.get('from') not in ids:
                errors.append(f"edge from unknown node {e.get('from')}")
            if e.get('to') not in ids:
                errors.append(f"edge to unknown node {e.get('to')}")
        # cycle check
        adj = {}
        for e in edges:
            adj.setdefault(e.get('from'), []).append(e.get('to'))
        state = {}

        def dfs(u):
            state[u] = 1
            for v in adj.get(u, []):
                if state.get(v) == 1:
                    return True
                if state.get(v) is None and dfs(v):
                    return True
            state[u] = 2
            return False

        for nid in ids:
            if state.get(nid) is None and dfs(nid):
                errors.append('cycle detected in graph')
                break
        if nodes and not any(n.get('type') == 'source' for n in nodes):
            errors.append('no source node')
        if nodes and not any(n.get('type') in ('output', 'task') for n in nodes):
            errors.append('no output/task node')
        return errors

    # --------------------------------------------------------------- codegen
    def _task_id(self, node: Dict) -> str:
        label = node.get('label') or node.get('id') or 'task'
        safe = ''.join(c if c.isalnum() else '_' for c in label).strip('_').lower()
        return safe or 'task'

    def generate_dag(self, pipeline_id: str) -> str:
        doc = self.load(pipeline_id)
        if not doc:
            raise ValueError(f'pipeline not found: {pipeline_id}')
        nodes = doc.get('nodes', [])
        edges = doc.get('edges', [])
        errors = self.validate(nodes, edges)
        if errors:
            raise ValueError('invalid pipeline: ' + '; '.join(errors))

        by_id = {n['id']: n for n in nodes}
        downstream: Dict[str, List[str]] = {}
        indeg = {n['id']: 0 for n in nodes}
        for e in edges:
            downstream.setdefault(e['from'], []).append(e['to'])
            indeg[e['to']] = indeg.get(e['to'], 0) + 1

        dag_id = ''.join(c if c.isalnum() else '_' for c in doc.get('name', pipeline_id))
        now = datetime.utcnow()

        lines = [
            '"""',
            f'Generated by Synthetix Pipeline Designer from {pipeline_id}',
            f'Pipeline: {doc.get("name")}  nodes={len(nodes)} edges={len(edges)}',
            '"""',
            '',
            'from datetime import datetime, timedelta',
            'from airflow import DAG',
            'from airflow.providers.standard.operators.python import PythonOperator',
            'from airflow.providers.standard.operators.bash import BashOperator',
            'from airflow.sdk import Param',
            '',
            '',
            'def _run(**context):',
            '    print("Synthetix task running", context["task_instance"].task_id)',
            '    return True',
            '',
            '',
            f'default_args = {{',
            '    "owner": "synthetix",',
            '    "retries": 1,',
            '    "retry_delay": timedelta(minutes=5),',
            '}',
            '',
            '',
            f'dag = DAG(',
            f'    dag_id="{dag_id}",',
            f'    default_args=default_args,',
            f'    start_date=datetime({now.year}, {now.month}, {now.day}),',
            '    schedule=None,',
            '    catchup=False,',
            '    tags=["synthetix", "generated"],',
            ')',
            '',
        ]

        # emit tasks in topological order
        order = []
        queue = [nid for nid, d in indeg.items() if d == 0]
        seen = set()
        while queue:
            nid = queue.pop(0)
            if nid in seen:
                continue
            seen.add(nid)
            order.append(nid)
            for nxt in downstream.get(nid, []):
                indeg[nxt] -= 1
                if indeg[nxt] <= 0:
                    queue.append(nxt)
        for nid in nodes and [n['id'] for n in nodes]:
            if nid not in seen:
                order.append(nid)

        prev_vars = {}
        for nid in order:
            node = by_id.get(nid)
            if not node:
                continue
            var = self._task_id(node) + '_' + nid.replace('-', '_')
            ntype = node.get('type')
            cfg = node.get('config') or {}
            label = (node.get('label') or nid).replace('"', "'")

            if ntype == 'script' and cfg.get('command'):
                cmd = str(cfg['command']).replace('"', '\\"')
                body = (f'{var} = BashOperator(\n'
                        f'    task_id="{self._task_id(node)}",\n'
                        f'    bash_command="{cmd}",\n'
                        f'    dag=dag,\n'
                        f')')
            elif ntype == 'condition':
                body = (f'{var} = PythonOperator(\n'
                        f'    task_id="{self._task_id(node)}",\n'
                        f'    python_callable=_run,\n'
                        f'    dag=dag,\n'
                        f')  # condition node: {label}')
            elif ntype in ('model', 'skill', 'subdag'):
                body = (f'{var} = PythonOperator(\n'
                        f'    task_id="{self._task_id(node)}",\n'
                        f'    python_callable=_run,\n'
                        f'    op_kwargs={{"component": "{ntype}", "ref": "{label}"}},\n'
                        f'    dag=dag,\n'
                        f')')
            else:
                body = (f'{var} = PythonOperator(\n'
                        f'    task_id="{self._task_id(node)}",\n'
                        f'    python_callable=_run,\n'
                        f'    dag=dag,\n'
                        f')')
            lines.append(body)
            lines.append('')
            prev_vars[nid] = var

        # dependencies
        lines.append('# dependencies')
        for e in edges:
            a = prev_vars.get(e['from'])
            b = prev_vars.get(e['to'])
            if a and b:
                lines.append(f'{a} >> {b}')
        lines.append('')

        return '\n'.join(lines)

    def generate_and_store(self, pipeline_id: str) -> Dict[str, Any]:
        """Generate DAG code and write it next to the pipeline record"""
        code = self.generate_dag(pipeline_id)
        out = self.root / f'{pipeline_id}.dag.py'
        out.write_text(code, encoding='utf-8')
        return {'pipeline_id': pipeline_id, 'dag_file': str(out), 'code': code}


def create_pipeline_designer(config: SynthetixConfig, agent=None) -> SynthetixPipelineDesigner:
    return SynthetixPipelineDesigner(config, agent)
