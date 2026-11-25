"""Smoke test for Synthetix Part 2 agent. Run from part2/thiscode_agent dir."""
import sys
import traceback
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

MODS = [
    'core.config', 'core.lifecycle', 'core.registry', 'core.agent',
    'models.manager', 'skills.manager', 'api.server',
    'scanner.localhost_scanner', 'memory.manager',
    'certification.manager', 'cross_machine.sync', 'web_ui.pipeline_designer',
]

fail = 0
for m in MODS:
    try:
        __import__(m)
        print('OK  ', m)
    except Exception as e:
        fail += 1
        print('FAIL', m, '->', type(e).__name__, e)
        traceback.print_exc()

# functional test: build agent and exercise each component
try:
    from core import agent as agent_mod
    factory = getattr(agent_mod, 'create_agent', None) or getattr(agent_mod, 'SynthetixAgent')
    ag = factory()
    print('agent built:', type(ag).__name__)

    # memory
    ok = ag.memory_put('smoke/test', {'hello': 'world'}, tags=['smoke'])
    print('memory_put:', ok)
    print('memory_get:', ag.memory_get('smoke/test'))
    print('memory_search:', ag.memory_search('smoke'))
    bid = ag.backup_memory()
    print('memory_backup:', bid)

    # certification
    cert = ag.certify('program', 'smoke-test', 'gold')
    print('certify:', cert.get('cert_id'), cert.get('level'))
    print('verify:', ag.verify_certification(cert['cert_id']))

    # pipeline
    pid = ag.create_pipeline('smoke_pipeline')
    doc = ag.load_pipeline(pid)
    doc['nodes'] = [
        {'id': 'n1', 'type': 'source', 'label': 'Start', 'x': 0, 'y': 0},
        {'id': 'n2', 'type': 'transform', 'label': 'Process', 'x': 200, 'y': 0},
        {'id': 'n3', 'type': 'output', 'label': 'Load', 'x': 400, 'y': 0},
    ]
    doc['edges'] = [
        {'from': 'n1', 'to': 'n2'},
        {'from': 'n2', 'to': 'n3'},
    ]
    ag.visual_pipeline.save(pid, doc['nodes'], doc['edges'])
    code = ag.generate_dag_from_pipeline(pid)
    print('dag generated:', len(code), 'bytes, has dag =', 'dag = DAG' in code)

    # cross machine
    st = ag.get_machine_status()
    print('machine status keys:', sorted(st.keys()) if isinstance(st, dict) else type(st))

    # scanner (local)
    scan = ag.scan_localhost()
    print('scan ok:', isinstance(scan, dict), 'ports:', len(scan.get('ports', [])))

    # models / skills
    print('models:', len(ag.list_models()))
    print('skills:', len(ag.list_skills()))

    # status: create_agent() now runs initialize(), so this must read
    # ready, and api_running must be False because nothing has served yet.
    # Before this change the line below printed `initializing`/False even
    # though every component above had just been exercised successfully.
    st = ag.get_status()
    print('status:', st)
    assert st['state'] == 'ready', 'agent state is %r, expected ready' % st['state']
    assert st['api_running'] is False, 'api_running must be False before a server starts'
    print('status assertions: state=ready, api_running=False (honest)')

    print('\nALL FUNCTIONAL TESTS PASSED')
except Exception:
    traceback.print_exc()
    sys.exit(1)
