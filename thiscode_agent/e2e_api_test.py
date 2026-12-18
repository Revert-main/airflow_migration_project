"""End-to-end test of the Synthetix HTTP API: boot uvicorn, hit every route.

Covers the routes whose parameters were changed from query-string scalars to
JSON body models. Prints one line per request so a regression shows up as FAIL.
"""
import json
import re
import sys
import threading
import time
import urllib.error
import urllib.request

sys.path.insert(0, '.')

from core.agent import create_agent   # noqa: E402
import uvicorn                        # noqa: E402

PORT = 8196
BASE = 'http://127.0.0.1:%d' % PORT


def call(path, method='GET', body=None, expect=200):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method,
                                 headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            raw = r.read().decode()
            return r.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, (json.loads(raw) if raw else {})
        except Exception:
            return e.code, raw[:160]
    except Exception as e:
        return 'ERR', str(e)[:160]


agent = create_agent()
server = uvicorn.Server(uvicorn.Config(agent.api.app, host='127.0.0.1',
                                       port=PORT, log_level='warning'))
threading.Thread(target=server.run, daemon=True).start()
for _ in range(80):
    time.sleep(0.5)
    if server.started:
        break
print('server.started =', server.started)

# --- fixtures -------------------------------------------------------------
st, pipe = call('/pipeline/create', 'POST', {'name': 'e2e'})
pipe_id = pipe.get('pipeline_id') if st == 200 else None
st2, cert = call('/certification/certify', 'POST',
                 {'target_type': 'program', 'target_id': 'e2e', 'level': 'gold'})
cert_id = cert.get('cert_id') if st2 == 200 else None
# compose needs skills that actually exist, otherwise it is a 404 by design
st3, skills = call('/skills')
skill_ids = ([s.get('skill_id') or s.get('id') for s in skills][:2]
             if st3 == 200 and isinstance(skills, list) else [])
st4, gen = call('/api/generate', 'POST',
                {'spec': {'name': 'e2e_api',
                          'endpoints': [{'method': 'GET', 'path': '/ping', 'handler': 'ping'}]}})
gen_id = gen.get('api_id') if st4 == 200 else None
print('fixture pipe=%s cert=%s skills=%s gen=%s'
      % (pipe_id, cert_id, skill_ids, gen_id))
# a real machine id, for /machines/{machine_id}/status
st5, mach = call('/machines')
_machines = (mach.get('machines') if st5 == 200 and isinstance(mach, dict)
             else None) or []
machine_id = _machines[0].get('machine_id') if _machines else None
print('fixture machine=%s' % machine_id)

# Scratch paths this test owns. /files/write must round-trip through a file
# under the OS temp dir, never through a real project file.
import os
import tempfile
SCRATCH_DIR = os.path.join(tempfile.gettempdir(), 'synthetix-e2e')
os.makedirs(SCRATCH_DIR, exist_ok=True)
SCRATCH = os.path.join(SCRATCH_DIR, 'roundtrip.txt')

TESTS = [
    ('GET',  '/health',                  None,                   200),
    ('GET',  '/status',                  None,                   200),
    ('GET',  '/skills',                  None,                   200),
    ('GET',  '/models',                  None,                   200),
    ('GET',  '/machines',                None,                   200),
    ('GET',  '/models?provider=x',       None,                   200),
    ('POST', '/scan',                    {'deep': True},         200),
    ('POST', '/memory/put',              {'key': 'e2e/z', 'value': 1, 'tier': 'warm', 'tags': []}, 200),
    ('POST', '/memory/get',              {'key': 'e2e/z', 'tier': 'warm'}, 200),
    ('POST', '/memory/search',           {'query': 'e2e', 'limit': 5}, 200),
    ('POST', '/memory/tier',             {'tier': 'cold'},       200),
    ('POST', '/memory/backup',           {'tier': 'warm'},       200),
    ('POST', '/memory/restore',          {'backup_id': 'nope', 'tier': 'warm'}, 200),
    ('POST', '/memory/delete',           {'key': 'e2e/z', 'tier': 'warm'}, 200),
    ('POST', '/certification/certify',   {'target_type': 'program', 'target_id': 'e2e2', 'level': 'silver'}, 200),
    ('POST', '/certification/verify',    {'cert_id': cert_id or 'nope'}, 200),
    ('POST', '/skills/install',          {'skill_id': 'nope-skill'}, 200),
    # unknown skill id must be a client error, not a 500
    ('POST', '/skills/compose',          {'skill_ids': ['nope-1'], 'name': 'bad'}, 404),
    # real skill ids -> composed successfully
    ('POST', '/skills/compose',
     {'skill_ids': skill_ids, 'name': 'e2e-comp'}, 200 if len(skill_ids) >= 2 else 404),
    ('POST', '/pipeline/create',         {'name': 'e2e2'},       200),
    ('POST', '/pipeline/save',           {'pipeline_id': pipe_id, 'name': 'e2e',
                                          'nodes': [{'id': 'n1', 'type': 'source', 'label': 'S', 'x': 0, 'y': 0},
                                                    {'id': 'n2', 'type': 'output', 'label': 'O', 'x': 1, 'y': 0}],
                                          'edges': [{'from': 'n1', 'to': 'n2'}]}, 200),
    ('POST', '/pipeline/generate-dag',   {'pipeline_id': pipe_id}, 200),
    # the designer could be written to but never listed: no route exposed
    # list(), so a UI had nothing to render the pipelines it could create
    ('GET',  '/pipelines',                None,                   200),
    # generate -> deploy round trip
    ('POST', '/api/generate',            {'spec': {'name': 'e2e_api',
                                                   'endpoints': [{'method': 'GET', 'path': '/ping', 'handler': 'ping'}]}}, 200),
    ('POST', '/api/deploy',              {'api_id': gen_id or 'nope'}, 200),
    # unknown api id -> 404, not 500
    ('POST', '/api/deploy',              {'api_id': 'api-does-not-exist'}, 404),
    ('POST', '/agent/update/apply',      {'update_id': 'nope'},  200),
    ('POST', '/agent/update/check',      None,                   200),
    # malformed spec: extra key 'id' -> must be 400, was 500 before the fix
    ('POST', '/models/install',          {'model_spec': {'id': 'e2e-model', 'provider': 'x', 'model_id': 'm'}}, 400),
    # malformed spec must be 400 (client error), never 500
    ('POST', '/models/install',          {'model_spec': {'id': 'bad-only'}}, 400),
    ('POST', '/models/install',          {'model_spec': {'model_id': 'e2e-ok',
                                                          'provider': 'opencode',
                                                          'name': 'E2E',
                                                          'endpoint': 'http://127.0.0.1:4097',
                                                          'api_key_env': 'NONE',
                                                          'context_window': 8192,
                                                          'max_output': 1024,
                                                          'supports_tools': True,
                                                          'supports_vision': False,
                                                          'supports_audio': False,
                                                          'tier': 'free',
                                                          'capabilities': ['chat']}}, 200),
    # GET /models must still work after a str-provider install (to_dict bug)
    ('GET',  '/models',                  None,                   200),
    ('POST', '/sync',                    {'source': 'windows', 'target': 'windows'}, 200),

    # --- the surface no test ever touched, found by reading /openapi.json ----
    # Read-only or trivially reversible routes. /exec, /exec/script,
    # /skills/execute and /models/call are deliberately absent: they run
    # commands on this host or make a real outbound model call, and a
    # status-code sweep must not fire those blind. Naming the exclusion here
    # is the point -- they stay visible as uncovered instead of quietly
    # looking tested.
    ('GET',  '/skills/no-such-skill',     None,                              404),
    ('GET',  '/models/no-such-model',     None,                              404),
    ('GET',  '/certification/%s' % (cert_id or 'missing'),      None,        200),
    ('GET',  '/pipeline/%s' % (pipe_id or 'missing'),           None,        200),
    ('GET',  '/machines/%s/status' % (machine_id or 'missing'), None,        200),
    ('POST', '/files/list',               {'path': SCRATCH_DIR},             200),
    ('POST', '/files/exists',             {'path': SCRATCH},                 200),
    ('POST', '/files/write',              {'path': SCRATCH,
                                           'content': 'e2e-round-trip'},      200),
    ('GET',  '/stimming/e2e-stream',      None,                              200),
    ('POST', '/stimming/e2e-stream',      {'message': {'type': 'ping'}},      200),
    ('POST', '/scan/all',                 {'deep': False},                   200),
    ('GET',  '/scan/ports/%s' % (machine_id or 'missing'), None,             200),
    ('GET',  '/scan/ports/%s?ports=80,8788' % (machine_id or 'missing'), None, 200),
    ('GET',  '/scan/ports/%s?ports=80,8788&resolve=0' % (machine_id or 'missing'), None, 200),
]

ok = 0
failures = []
for method, path, body, expect in TESTS:
    st, body_out = call(path, method, body)
    good = (st == expect)
    if good:
        ok += 1
    else:
        failures.append((method, path, 'got %s want %s' % (st, expect), str(body_out)[:140]))
    print('%s %s %-34s -> %s (want %s)' % ('OK  ' if good else 'FAIL', method, path, st, expect))

# --- the body, not just the status code ---------------------------------
# opencode exposes /api/info precisely because a 200 on a route proves only
# that the route exists. Assert what a client would actually act on: an
# initialized agent that is honestly serving. This was `initializing`/False
# while answering requests, because create_agent() never called initialize().
st, info = call('/status', 'GET', None)
state = info.get('state') if isinstance(info, dict) else None
running = info.get('api_running') if isinstance(info, dict) else None
truthy = (st == 200 and state == 'ready' and running is True)
print('%s /status body: state=%r api_running=%r (want ready/True)'
      % ('OK  ' if truthy else 'FAIL', state, running))
if not truthy:
    failures.append(('GET', '/status', 'body', str(info)[:140]))

# --- lifecycle endpoints must move the state they claim to move ----------
# start() flips to RUNNING and spawns the configured API server on its own
# port; stop() cancels those tasks and flips to SHUTTING_DOWN. Both mutate
# global agent state, so they run after the ready assertion above, and they
# are asserted on the resulting state rather than on HTTP alone: a bare 200
# would pass even if the agent never changed mode at all.
for label, path, flag, want in (
        ('/agent/start', '/agent/start', 'started', 'running'),
        ('/agent/stop',  '/agent/stop',  'stopped', 'shutting_down')):
    st, out = call(path, 'POST', None)
    _, now_status = call('/status', 'GET', None)
    now = now_status.get('state') if isinstance(now_status, dict) else None
    flag_ok = isinstance(out, dict) and out.get(flag) is True
    good = (st == 200 and flag_ok and now == want)
    print('%s %s -> http=%s state=%r (want 200/%s=True/%s)'
          % ('OK  ' if good else 'FAIL', label, st, now, flag, want))
    if not good:
        failures.append(('POST', label, 'state=%s' % now, str(now_status)[:140]))

# --- /files/write and /files/read must round-trip real content ----------
# Searching the serialized body rather than one field name keeps this honest
# without hard-coding a response shape that a later refactor may rename.
st, read_back = call('/files/read', 'POST', {'path': SCRATCH})
found = 'e2e-round-trip' in json.dumps(read_back) if st == 200 else False
print('%s /files/read round-trip: http=%s text_present=%r'
      % ('OK  ' if found else 'FAIL', st, found))
if not found:
    failures.append(('POST', '/files/read', 'round-trip', str(read_back)[:140]))

# --- the page the owner actually types at ---------------------------------
# /ui serves HTML and /ui/logo.svg serves an image, so neither belongs in the
# table above: parse() runs json.loads on the body and would report ERR for a
# perfectly healthy page. Checked directly instead, and on the content type
# as well as the status -- markup served as text/plain still loads in a
# browser but never runs its script, which reads as "the UI does nothing".
import urllib.request as _urlreq


def raw(path):
    try:
        with _urlreq.urlopen(BASE + path, timeout=30) as r:
            return r.status, r.headers.get('content-type', ''), r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get('content-type', ''), e.read().decode('utf-8', 'replace')[:120]
    except Exception as e:
        return 'ERR', '', str(e)[:120]


st, ctype, body = raw('/ui')
# The page is more than "an HTML exists": it must be this program's shell --
# the taskbar, the Options menu and the panels the runner links to.
ui_need = ('id="msgs"', 'id="taskbar"', 'id="optMenu"', 'WhatisThis',
           'id="tools"', 'id="skills"', 'id="plugins"', 'id="settings"')
ui_missing = [n for n in ui_need if n not in body]
ui_ok = (st == 200 and 'text/html' in ctype and not ui_missing)
print('%s /ui: http=%s type=%s chars=%d%s' %
      ('OK  ' if ui_ok else 'FAIL', st, ctype, len(body),
       '  missing ' + ','.join(ui_missing) if ui_missing else ''))
if not ui_ok:
    failures.append(('GET', '/ui', ctype + ' missing=' + ','.join(ui_missing), body[:120]))

st, ctype, body = raw('/ui/logo.svg')
logo_ok = (st == 200 and 'svg' in ctype and '<svg' in body)
print('%s /ui/logo.svg: http=%s type=%s' % ('OK  ' if logo_ok else 'FAIL', st, ctype))
if not logo_ok:
    failures.append(('GET', '/ui/logo.svg', ctype, body[:120]))

# --- /chat is the route the UI types at -----------------------------------
# It reaches out to a model, so a 200 depends on one being installed and
# answering. The contract that must hold either way is that the route exists
# and parses its body: 404, 405 or 422 would mean the program cannot be
# talked to at all, which is the failure the page would report as silence.
st, out = call('/chat', 'POST', {'messages': [{'role': 'user', 'content': 'reply with PONG'}],
                                 'allow_tools': False, 'max_tokens': 16})
chat_ok = st in (200, 502)
print('%s /chat: http=%s (200 = answered, 502 = no model reachable; both live)'
      % ('OK  ' if chat_ok else 'FAIL', st))
if not chat_ok:
    failures.append(('POST', '/chat', 'http=%s' % st, str(out)[:120]))

# --- /settings is the route the Settings panel reads and writes ------------
# A settings form is only safe if three things hold at once: GET never hands
# back the key, PUT refuses anything outside the whitelist, and a bad value is
# rejected instead of being written into config.json. The round trip is put
# back at the end, so running the suite does not change how this install runs.
orig_interval = agent.config.get('scanner.scan_interval')

st, got = call('/settings', 'GET', None)
set_ok = (st == 200 and isinstance(got, dict)
          and isinstance(got.get('settings'), dict)
          and isinstance(got.get('editable'), list))
leak = ''
if set_ok:
    blob = json.dumps(got)
    for name in ('security.api_key', 'SYNTHETIX_API_KEY'):
        val = agent.config.get(name) or ''
        if val and len(val) >= 8 and val in blob:
            leak = 'key value present in GET /settings'
    if any(k.split('.')[-1] == 'api_key' for k in got['editable']):
        leak = leak or 'api_key listed as editable'
    if 'security.api_key' in got['settings']:
        leak = leak or 'api_key returned in settings'
print('%s GET /settings: http=%s fields=%s%s'
      % ('OK  ' if (set_ok and not leak) else 'FAIL', st,
         sorted(got.get('settings', {})) if set_ok else None,
         ('  LEAK: ' + leak) if leak else ''))
if not set_ok or leak:
    failures.append(('GET', '/settings', 'leak=%s' % leak, str(got)[:140]))

# a key outside the whitelist must be refused outright, not silently dropped
st, out = call('/settings', 'PUT', {'settings': {'security.api_key': 'pwned'}})
wl_ok = (st == 400)
print('%s PUT /settings unknown key: http=%s' % ('OK  ' if wl_ok else 'FAIL', st))
if not wl_ok:
    failures.append(('PUT', '/settings/security.api_key', 'got %s want 400' % st, str(out)[:140]))

# a value of the wrong shape must land in rejected and leave config alone
st, out = call('/settings', 'PUT', {'settings': {'api.rate_limit': 'not-a-number'}})
before = agent.config.get('api.rate_limit')
type_ok = (st == 200 and out.get('rejected', {}).get('api.rate_limit')
           and agent.config.get('api.rate_limit') == before)
print('%s PUT /settings bad type: http=%s rejected=%r stored=%r'
      % ('OK  ' if type_ok else 'FAIL', st, out.get('rejected'), agent.config.get('api.rate_limit')))
if not type_ok:
    failures.append(('PUT', '/settings/bad-type', 'rejected=%r' % out.get('rejected'),
                     'stored=%r' % agent.config.get('api.rate_limit')))

# a negative rate limit is a valid int but an impossible one
st, out = call('/settings', 'PUT', {'settings': {'api.rate_limit': -5}})
neg_ok = (st == 200 and out.get('rejected', {}).get('api.rate_limit'))
print('%s PUT /settings negative: http=%s rejected=%r'
      % ('OK  ' if neg_ok else 'FAIL', st, out.get('rejected')))
if not neg_ok:
    failures.append(('PUT', '/settings/negative', 'got %s' % st, str(out)[:140]))

# the real write: change a harmless key, confirm it landed, then put it back
st, out = call('/settings', 'PUT', {'settings': {'scanner.scan_interval': 30}})
write_ok = (st == 200 and out.get('applied', {}).get('scanner.scan_interval') == 30
            and agent.config.get('scanner.scan_interval') == 30)
print('%s PUT /settings write: http=%s applied=%r'
      % ('OK  ' if write_ok else 'FAIL', st, out.get('applied')))
if not write_ok:
    failures.append(('PUT', '/settings/write', 'got %s' % st, str(out)[:140]))

# restore whatever it was before the suite touched it
if orig_interval is not None and orig_interval != 30:
    call('/settings', 'PUT', {'settings': {'scanner.scan_interval': orig_interval}})
    if agent.config.get('scanner.scan_interval') != orig_interval:
        failures.append(('PUT', '/settings/restore', 'unchanged',
                         repr(agent.config.get('scanner.scan_interval'))))
        print('FAIL /settings restore: wanted %r' % orig_interval)


# --- /calc is the route the Calculator panel types at ----------------------
# Two failures must stay distinguishable over HTTP. A malformed request is a
# 4xx: the caller got the shape wrong. A formula that does not evaluate is a
# 200 carrying ok:false: the endpoint worked, the arithmetic did not.
# Collapsing both into 500 is how a calculator that can only ever say
# "server error" happens, so neither is allowed to swallow the other.
def check_calc(label, body, predicate, expect_http=200):
    st, out = call('/calc', 'POST', body)
    good = (st == expect_http and isinstance(out, dict) and predicate(out))
    print('%s /calc %s: http=%s' % ('OK  ' if good else 'FAIL', label, st))
    if not good:
        failures.append(('POST', '/calc/' + label, 'http=%s' % st, str(out)[:160]))
    return out


check_calc('happy path BIN(255)', {'formula': 'BIN(255)'}, lambda o:
           o.get('ok') is True and o.get('count') == 1
           and o.get('results', [{}])[0].get('result') == '11111111')

# one bad formula in a batch still answers 200; ok:false marks the batch
check_calc('batch with one bad formula',
           {'formulas': ['BIN(255)', '1+1', 'nope(']}, lambda o:
           o.get('ok') is False and o.get('count') == 3
           and o['results'][0].get('result') == '11111111'
           and o['results'][1].get('result') == 2
           and o['results'][2].get('ok') is False)

# an unknown function names itself in the error instead of raising
check_calc('unknown function', {'formula': 'NOTAFUNCTION(1)'}, lambda o:
           o.get('ok') is False
           and 'function' in str(o.get('results', [{}])[0]
                                 .get('error', '')).lower())

# The security contract: text is parsed, never executed. Anything here
# coming back ok:true would mean the parser had reached into Python.
for hostile in ("__import__('os')", "open('/etc/passwd')", "().__class__",
                "exec('print(1)')", "eval('1')"):
    check_calc('hostile ' + hostile[:20], {'formula': hostile},
               lambda o: o.get('ok') is False)

# a cell grid is data the formula reads, not code it runs
check_calc('cell grid SUM(A1:A3)',
           {'formula': 'SUM(A1:A3)',
            'cells': {'A1': 10, 'A2': 20, 'A3': 30}}, lambda o:
           o.get('ok') is True and o['results'][0].get('result') == 60)

# advanced time: a real cron schedule resolves to a concrete future moment
check_calc('cron next', {'formula': "CRON_NEXT('0 9 * * 1-5')"}, lambda o:
           o.get('ok') is True
           and isinstance(o['results'][0].get('result'), str)
           and len(o['results'][0]['result']) >= 16)

# the reference is generated from the registry, so the UI's help cannot
# describe a function the engine does not have
st, catalog = call('/calc/functions', 'GET', None)
groups = catalog.get('groups') if isinstance(catalog, dict) else None
catalog_names = {f['name'] for g in (groups or []) for f in g.get('functions', [])}
need = {'SUM', 'IF', 'CRON_NEXT', 'BITAND', 'BIN2DEC', 'DATEADD'}
fn_ok = (st == 200 and len(groups or []) >= 6 and need <= catalog_names
         and isinstance(catalog.get('conventions'), list))
print('%s GET /calc/functions: http=%s groups=%d functions=%d'
      % ('OK  ' if fn_ok else 'FAIL', st, len(groups or []), len(catalog_names)))
if not fn_ok:
    failures.append(('GET', '/calc/functions', 'groups=%s' % len(groups or []),
                     'missing=%s' % sorted(need - catalog_names)))

# request shape is the only thing allowed to produce a 4xx
for label, body, want in (('empty', {}, 400),
                          ('too many formulas', {'formulas': ['1'] * 500}, 400),
                          ('cells not an object', {'formula': '1', 'cells': 'x'}, 422),
                          ('formula not text', {'formula': 123}, 422)):
    st, out = call('/calc', 'POST', body)
    good = (st == want)
    print('%s /calc reject %s: http=%s (want %s)'
          % ('OK  ' if good else 'FAIL', label, st, want))
    if not good:
        failures.append(('POST', '/calc/' + label, 'got %s want %s' % (st, want),
                         str(out)[:160]))


# --- /resources is where the RAM question gets answered ---------------------
# The two guests (WSL and the VMware VM) are reserved out of the host before
# any service starts, so this route reads their real limits from the files
# that enforce them. It must be read-only and it must be complete: a partial
# answer here is how "why is the box at 94%?" goes unasked.
st, res = call('/resources', 'GET', None)
host = res.get('host') if isinstance(res, dict) else None
guests = res.get('guests') if isinstance(res, dict) else None
procs = res.get('processes') if isinstance(res, dict) else None
res_ok = (st == 200 and isinstance(host, dict) and host.get('total_mb')
          and isinstance(guests, dict) and guests.get('wsl')
          and isinstance(procs, list) and procs
          and procs[0].get('mb') is not None
          and guests.get('claim_percent') is not None)
print('%s GET /resources: http=%s host=%s wsl=%s committed=%s%% top=%s'
      % ('OK  ' if res_ok else 'FAIL', st, (host or {}).get('total_mb'),
         (guests or {}).get('wsl', {}).get('memory_mb'),
         (guests or {}).get('claim_percent'),
         (procs or [{}])[0].get('name')))
if not res_ok:
    failures.append(('GET', '/resources', 'host=%r' % host, str(res)[:160]))

# the claim arithmetic must add up, or the panel would show a tidy bar that
# is simply not true
if res_ok:
    left = guests.get('left_for_windows_mb')
    total = host.get('total_mb')
    add_up = (left is not None
              and abs((total - guests['committed_mb']) - left) <= 1)
    print('%s /resources arithmetic: total-committed=%s left=%s'
          % ('OK  ' if add_up else 'FAIL',
             total - guests['committed_mb'], left))
    if not add_up:
        failures.append(('GET', '/resources/arithmetic',
                         'left=%s' % left, 'total=%s' % total))


# --- the file routes are this program's answer to FTP ----------------------
# /files/read and /files/write are text and stop at the encoding boundary,
# which is exactly why they could not replace an FTP server. These two have
# to move bytes: upload takes multipart, download streams. Both are tested
# against every byte value, because a panel that round-trips clean ASCII and
# mangles one invalid UTF-8 sequence has still corrupted the file.
import os as _os
import urllib.parse as _urlparse
import urllib.request as _urlreq

XFER_DIR = _os.path.join(SCRATCH_DIR, 'xfer')
_os.makedirs(XFER_DIR, exist_ok=True)
XFER = _os.path.join(XFER_DIR, 'xfer.bin')
BINARY = bytes(range(256)) * 8          # all 256 byte values, repeated


def raw_get(path):
    req = _urlreq.Request(BASE + path, method='GET')
    try:
        with _urlreq.urlopen(req, timeout=120) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except Exception as e:
        return 'ERR', str(e)[:160].encode()


def raw_post_multipart(path, field, filename, data):
    # A hand-built multipart body: the boundary is chosen here so the test
    # never depends on a client library's framing being byte-identical to
    # the browser's.
    boundary = '----synthetix-e2e-%d' % int(time.time() * 1000)
    body = (b'--' + boundary.encode() + b'\r\n'
            b'Content-Disposition: form-data; name="' + field.encode() +
            b'"; filename="' + filename.encode() + b'"\r\n'
            b'Content-Type: application/octet-stream\r\n\r\n' +
            data + b'\r\n--' + boundary.encode() + b'--\r\n')
    req = _urlreq.Request(BASE + path, data=body, method='POST')
    req.add_header('Content-Type',
                   'multipart/form-data; boundary=' + boundary)
    try:
        with _urlreq.urlopen(req, timeout=120) as r:
            raw = r.read().decode()
            return r.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, (json.loads(raw) if raw else {})
        except Exception:
            return e.code, raw[:160]
    except Exception as e:
        return 'ERR', str(e)[:160]


st, up = raw_post_multipart('/files/upload?dest=' + _urlparse.quote(XFER_DIR),
                            'file', 'xfer.bin', BINARY)
on_disk = open(XFER, 'rb').read() if _os.path.isfile(XFER) else b''
up_ok = (st == 200 and isinstance(up, dict)
         and up.get('bytes') == len(BINARY) and on_disk == BINARY)
print('%s POST /files/upload (binary, %d bytes): http=%s wrote=%d'
      % ('OK  ' if up_ok else 'FAIL', len(BINARY), st, len(on_disk)))
if not up_ok:
    failures.append(('POST', '/files/upload', 'bytes=%r' % (up or {}).get('bytes'),
                     'disk=%d' % len(on_disk)))

# and back down again: the same bytes, not a re-encoding of them
dl_st, got = raw_get('/files/download?path=' + _urlparse.quote(XFER))
dl_ok = (dl_st == 200 and got == BINARY)
print('%s GET  /files/download (same bytes): http=%s got=%d'
      % ('OK  ' if dl_ok else 'FAIL', dl_st, len(got)))
if not dl_ok:
    failures.append(('GET', '/files/download', 'len=%s' % len(got),
                     'want=%d' % len(BINARY)))

# a missing file is a client error, and a missing download must never be a
# 200 with an empty body -- the browser would save an empty file and the
# owner would believe it was the real one
nf_st, nf = raw_get('/files/download?path=' + _urlparse.quote(XFER + '.nope'))
nf_ok = (nf_st == 404)
print('%s GET  /files/download missing -> 404: got %s'
      % ('OK  ' if nf_ok else 'FAIL', nf_st))
if not nf_ok:
    failures.append(('GET', '/files/download/missing', '404', str(nf_st)))

st, listing = call('/files/list', 'POST', {'path': XFER_DIR})
_names = [str(e.get('name') or e.get('path') or '')
          for e in (listing if isinstance(listing, list) else [])]
list_ok = (st == 200 and 'xfer.bin' in _names)
print('%s POST /files/list sees the upload: http=%s entries=%d'
      % ('OK  ' if list_ok else 'FAIL', st, len(_names)))
if not list_ok:
    failures.append(('POST', '/files/list', 'xfer.bin in %s' % _names[:5],
                     'http=%s' % st))

sub = _os.path.join(XFER_DIR, 'made-by-e2e')
st, mk = call('/files/mkdir', 'POST', {'path': sub})
mk_ok = (st == 200 and isinstance(mk, dict) and mk.get('success')
         and _os.path.isdir(sub))
print('%s POST /files/mkdir: http=%s isdir=%s'
      % ('OK  ' if mk_ok else 'FAIL', st, _os.path.isdir(sub)))
if not mk_ok:
    failures.append(('POST', '/files/mkdir', str(mk)[:80], 'isdir=%s' % _os.path.isdir(sub)))

# Deletion must refuse without an explicit confirm. A file manager that
# deletes on a stray click is a file manager that eventually deletes the
# wrong thing, so this assertion is about safety, not about the endpoint
# being wired up.
st, refused = call('/files/delete', 'POST', {'path': XFER, 'confirm': False})
refuse_ok = (st == 200 and isinstance(refused, dict)
             and refused.get('success') is False
             and _os.path.isfile(XFER))
print('%s POST /files/delete refuses without confirm: http=%s still_there=%s'
      % ('OK  ' if refuse_ok else 'FAIL', st, _os.path.isfile(XFER)))
if not refuse_ok:
    failures.append(('POST', '/files/delete/no-confirm', str(refused)[:100],
                     'exists=%s' % _os.path.isfile(XFER)))

st, gone = call('/files/delete', 'POST', {'path': sub, 'confirm': True})
del_ok = (st == 200 and isinstance(gone, dict) and gone.get('success')
          and not _os.path.exists(sub))
print('%s POST /files/delete with confirm: http=%s gone=%s'
      % ('OK  ' if del_ok else 'FAIL', st, not _os.path.exists(sub)))
if not del_ok:
    failures.append(('POST', '/files/delete/confirm', str(gone)[:100],
                     'exists=%s' % _os.path.exists(sub)))


# --- the owner's key must not be rate-limited ------------------------------
# Rate limiting exists to slow traffic that has not proved who it is. Once
# the owner's key is on the request the limiter has nothing left to do.
# Testing only the exempt half would pass on a limiter that was simply
# broken and never limited anything, so the anon half is asserted too --
# and auth is switched off for it, because with auth on, a keyless request
# is refused 401 before the limiter is ever reached and the test would
# prove nothing about the limiter at all.
_rl_before = agent.config.get('api.rate_limit')
_key_before = agent.config.get('security.api_key')
_req_before = agent.config.get('security.api_key_required')
try:
    agent.config.set('api.rate_limit', 3)
    agent.config.set('security.api_key', 'e2e-exempt-key')
    agent.config.set('security.api_key_required', False)

    anon = []
    for _ in range(12):
        st_a, _ = call('/memory/put', 'POST',
                       {'key': 'e2e/rl', 'value': 1, 'tier': 'warm', 'tags': []})
        anon.append(st_a)
    n_429 = sum(1 for s in anon if s == 429)
    bitten = n_429 > 0
    print('%s rate limit bites without the key: %d x429 of 12'
          % ('OK  ' if bitten else 'FAIL', n_429))
    if not bitten:
        failures.append(('POST', '/rate-limit/bites', 'some 429', str(anon)))

    keyed = []
    for _ in range(12):
        req_k = _urlreq.Request(BASE + '/memory/put', method='POST',
                                data=json.dumps({'key': 'e2e/rl', 'value': 1,
                                                 'tier': 'warm', 'tags': []}).encode(),
                                headers={'Content-Type': 'application/json',
                                         'X-API-Key': 'e2e-exempt-key'})
        try:
            with _urlreq.urlopen(req_k, timeout=30) as r:
                keyed.append(r.status)
        except urllib.error.HTTPError as e:
            keyed.append(e.code)
        except Exception:
            keyed.append('ERR')
    exempt = all(s == 200 for s in keyed)
    print('%s key exempts the owner from the limiter: %s'
          % ('OK  ' if exempt else 'FAIL', keyed))
    if not exempt:
        failures.append(('POST', '/rate-limit/exempt', 'all 200', str(keyed)))
finally:
    agent.config.set('api.rate_limit', _rl_before)
    agent.config.set('security.api_key', _key_before)
    agent.config.set('security.api_key_required', _req_before)


# --- the four routes that coverage had never exercised ----------------------
# /exec and /exec/script are now wired to the Command Panel's Run tab, so an
# untested route is an untested button. Shapes here are asserted from a
# measured probe, not assumed.
import os as _os2
import tempfile as _tf

_RUN_DIR = _os2.path.join(_tf.gettempdir(), 'synthetix-e2e-run')
_os2.makedirs(_RUN_DIR, exist_ok=True)
_PS1 = _os2.path.join(_RUN_DIR, 'probe.ps1')
with open(_PS1, 'w', encoding='utf-8') as _f:
    _f.write('Write-Output "probe-ok"\nexit 0\n')


def check_exec(label, body, predicate):
    st, out = call('/exec', 'POST', body)
    good = st == 200 and isinstance(out, dict) and predicate(out)
    print('%s /exec %s: http=%s exit=%s shell=%s'
          % ('OK  ' if good else 'FAIL', label, st,
             out.get('exit_code') if isinstance(out, dict) else '?',
             out.get('shell') if isinstance(out, dict) else '?'))
    if not good:
        failures.append(('POST', '/exec/' + label, str(out)[:160], 'http=%s' % st))
    return out


# A command that succeeds must prove its output actually arrived, not merely
# that the route answered 200.
out = check_exec('echo', {'command': 'echo probe-ok'},
                 lambda o: o.get('exit_code') == 0 and 'probe-ok' in (o.get('stdout') or ''))

# A failing command must report its real exit code. /exec always answers 200
# -- the contract lives in the body -- so a swallowed non-zero would look
# exactly like success to anything only reading the status line.
check_exec('nonzero exit', {'command': 'exit 7'},
           lambda o: o.get('exit_code') == 7)

# An unknown shell must be refused, not silently run through a fallback and
# then reported back as the requested shell. Asking for a shell that is not
# installed used to return exit_code 0 with shell='zsh' on a box with no zsh
# -- a false success nothing downstream would ever retry.
out = check_exec('unknown shell refused',
                 {'command': 'echo x', 'shell': 'zsh'},
                 lambda o: o.get('exit_code') == -1 and bool(o.get('error')))

out = check_exec('cmd shell', {'command': 'echo cmd-ok', 'shell': 'cmd'},
                 lambda o: o.get('exit_code') == 0 and 'cmd-ok' in (o.get('stdout') or ''))


def check_script(label, body, predicate, route='/exec/script'):
    st, out = call(route, 'POST', body)
    good = st == 200 and isinstance(out, dict) and predicate(out)
    print('%s %s %s: http=%s exit=%s err=%s'
          % ('OK  ' if good else 'FAIL', route, label, st,
             out.get('exit_code') if isinstance(out, dict) else '?',
             str(out.get('error'))[:40] if isinstance(out, dict) else '?'))
    if not good:
        failures.append(('POST', route + '/' + label, str(out)[:160], 'http=%s' % st))
    return out


# A missing script is reported in the body with a 200, not raised as a 404 --
# the route distinguishes "could not run it" from "you sent the wrong shape".
check_script('missing', {'script_path': _os2.path.join(_RUN_DIR, 'nope.ps1')},
             lambda o: o.get('error') == 'Script not found')

# The happy path has to prove the interpreter ran and its output came back.
check_script('ps1 runs', {'script_path': _PS1},
             lambda o: o.get('exit_code') == 0 and 'probe-ok' in (o.get('stdout') or ''))

st, out = call('/models/call', 'POST',
               {'model_id': 'no-such-model',
                'messages': [{'role': 'user', 'content': 'hi'}]})
model_ok = (st == 200 and isinstance(out, dict) and 'not found' in str(out.get('error', '')).lower())
print('%s POST /models/call unknown id: http=%s err=%s'
      % ('OK  ' if model_ok else 'FAIL', st, str(out.get('error'))[:50] if isinstance(out, dict) else out))
if not model_ok:
    failures.append(('POST', '/models/call/unknown', str(out)[:160], 'http=%s' % st))

st, out = call('/skills/execute', 'POST',
               {'skill_id': 'no-such-skill', 'params': {}, 'context': {}})
sk_bad = (st == 200 and isinstance(out, dict) and 'not found' in str(out.get('error', '')).lower())
print('%s POST /skills/execute unknown id: http=%s err=%s'
      % ('OK  ' if sk_bad else 'FAIL', st, str(out.get('error'))[:50] if isinstance(out, dict) else out))
if not sk_bad:
    failures.append(('POST', '/skills/execute/unknown', str(out)[:160], 'http=%s' % st))

# A *known* skill must load and run. This used to fail for every skill: the
# entry points named a synthetix_skills package that did not exist, so the
# route answered "Failed to load skill function" for all ten ids while still
# returning 200. Now that the package exists this is asserted, not merely
# reported -- a route that answers 200 with the failure in the body is exactly
# the shape a weaker check would wave through.
st, skills_raw = call('/skills', 'GET', None)
_skills = [s.get('skill_id') or s.get('id')
           for s in (skills_raw if isinstance(skills_raw, list) else [])]

# 'synthetix.scanner' is named rather than taken as whatever is first: its
# status action is cheap and deterministic, whereas the first-listed skill's
# default action is a full file read that needs a path. The route reads the
# skill's arguments from the nested 'params' object -- SkillExecuteRequest has
# skill_id/params/context only, so a field placed at the top level is dropped
# and the skill runs with empty params instead.
_TARGET = 'synthetix.scanner'
listed = _TARGET in _skills
print('%s GET /skills lists %s: %s skills'
      % ('OK  ' if listed else 'FAIL', _TARGET, len(_skills)))
if not listed:
    failures.append(('GET', '/skills/list', _TARGET, 'not in %s' % _skills))

if listed:
    st, out = call('/skills/execute', 'POST',
                   {'skill_id': _TARGET, 'params': {'action': 'status'},
                    'context': {}})
    loads = (st == 200 and isinstance(out, dict) and not out.get('error')
             and isinstance((out.get('result') or {}), dict))
    print('%s POST /skills/execute %s: http=%s %s'
          % ('OK  ' if loads else 'FAIL', _TARGET, st,
             'loaded' if loads else str(out.get('error'))[:60]))
    if not loads:
        failures.append(('POST', '/skills/execute/known', str(out)[:160],
                         'http=%s' % st))


# opencode exposes its own API surface so a client can find it. FastAPI
# already serves /openapi.json for every one of these routes, but nothing
# ever read it: "32 routes tested" was a hand-counted claim against 47 real
# ones. Reading the spec makes that a measured fraction and catches a route
# that silently drops off the surface.
st, spec = call('/openapi.json', 'GET', None)
paths = sorted(spec.get('paths', {})) if (st == 200 and isinstance(spec, dict)) else []
if not paths:
    print('FAIL /openapi.json: status=%r routes=%d (no contract served)' % (st, len(paths)))
    failures.append(('GET', '/openapi.json', 'contract', 'no paths'))
else:
    # Exercised paths carry real ids (/models/e2e-ok) while the spec lists
    # templates (/models/{model_id}); comparing them literally reported
    # routes that had just been tested as uncovered. Match the template
    # instead, and include the paths this script hits outside the TESTS
    # table (the status body check, the lifecycle block, the file read-back).
    exercised = ({t[1] for t in TESTS} | {'/status', '/openapi.json',
                                          '/agent/start', '/agent/stop',
                                          '/files/read', '/chat',
                                          '/settings', '/calc',
                                          '/calc/functions', '/ui',
                                          '/ui/logo.svg',
                                          '/files/list', '/files/download',
                                          '/files/upload', '/files/mkdir',
                                          '/files/delete', '/resources',
                                          '/exec', '/exec/script',
                                          '/models/call', '/skills/execute'})

    def _matches(pattern: str, path: str) -> bool:
        rx = ''.join('[^/]+' if part.startswith('{') else re.escape(part)
                     for part in re.split(r'(\{[^}]+\})', pattern))
        return re.fullmatch(rx, path) is not None

    uncovered = [p for p in paths
                 if not any(_matches(p, e) for e in exercised)]
    print('OK   /openapi.json: %d routes declared, %d exercised here, %d uncovered'
          % (len(paths), len(exercised & set(paths)), len(uncovered)))
    if uncovered:
        print('     uncovered:', ' '.join(uncovered))

print('\nPASS %d/%d' % (ok, len(TESTS)))
if failures:
    print('FAILURES:')
    for f in failures:
        print('   ', f)

server.should_exit = True
time.sleep(1)
if failures:
    sys.exit(1)
