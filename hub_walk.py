# Walk every hub group with a real HTTP probe (same endpoint /api/hub/run the
# page's "walk every group" button uses) and write a compact report.
# Runs sequentially: the portal drops concurrent hub-run requests.
import json, io, time, urllib.request

BASE = 'http://127.0.0.1/api/hub/run?drill=1&nested=1&group='
GROUPS = ['status','ai','aimodels','files','deploy','media','docs',
          'system','lan','mediatools','local80']
LOG = r'F:\Users\User\airflow_migration_project\hub_walk.log'

o = io.open(LOG, 'w', encoding='utf-8', errors='replace')


def s(v):
    """Some page snippets carry lone surrogates from broken scrapes; clean them
    so one bad byte cannot abort the whole walk."""
    if v is None:
        return ''
    if not isinstance(v, str):
        v = str(v)
    return v.encode('utf-8', 'replace').decode('utf-8')


summary = []
for g in GROUPS:
    t0 = time.time()
    try:
        with urllib.request.urlopen(BASE + g, timeout=120) as r:
            j = json.loads(r.read().decode('utf-8'))
    except Exception as e:
        o.write('%-11s ERROR %s (%.0fs)\n' % (g, type(e).__name__ + ': ' + str(e)[:90], time.time()-t0))
        summary.append((g, 'ERR', 0, 0, 0))
        continue
    grp = (j.get('groups') or [{}])[0]
    cards = grp.get('cards') or []
    up = grp.get('up', 0); total = grp.get('total', 0); down = grp.get('down', 0)
    o.write('=' * 78 + '\n')
    o.write('GROUP %-11s title=%s  %d/%d up, %d down, avg %sms  (%.0fs)\n'
            % (g, s(grp.get('title')), up, total, down, grp.get('avg_ms'), time.time()-t0))
    for c in cards:
        mark = 'OK ' if c.get('ok') else 'DOWN'
        o.write('  [%s] %-3s %-34s %-30s %sms\n'
                % (mark, str(c.get('status')), s(c.get('path')),
                   s(c.get('name'))[:34], c.get('ms')))
        if not c.get('ok'):
            o.write('        redirect=%r\n' % (s(c.get('redirect'))))
        inner = c.get('inner') or {}
        for w in (inner.get('work') or []):
            o.write('        work[%s] %s\n' % (w.get('kind'), s(w.get('snippet'))[:150]))
        for n in (inner.get('nested') or []):
            if not n.get('ok'):
                o.write('        NESTED DOWN %s status=%s\n' % (s(n.get('path')), n.get('status')))
    summary.append((g, 'ok' if grp.get('ok') else 'BAD', up, down, total))

o.write('\n' + '=' * 78 + '\nSUMMARY\n')
bad = 0
for g, st, up, down, total in summary:
    if st != 'ok':
        bad += 1
    o.write('  %-11s %-4s %s/%s up, %s down\n' % (g, st, up, total, down))
o.write('groups with problems: %d / %d\n' % (bad, len(summary)))
o.close()
print('wrote %s (bad=%d)' % (LOG, bad))
