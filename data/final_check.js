const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = 'F:\\Users\\User\\airflow_migration_project';
const checks = [];
function add(name, ok, info) { checks.push({ name, ok, info }); }
function get(p) {
  return new Promise((resolve) => {
    const r = http.get({ host: '127.0.0.1', port: 80, path: p }, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: b }));
    });
    r.on('error', (e) => resolve({ status: 0, body: e.message }));
    r.setTimeout(30000, () => { r.destroy(); resolve({ status: 0, body: 'timeout' }); });
  });
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

(async () => {
  // naming: auto-fix sessions get --title
  const server = fs.readFileSync(path.join(ROOT, 'chocolate_server', 'server.cjs'), 'utf8');
  add('T1 auto-fix session titled', server.includes('--title "') && server.includes("const fixTitle = 'AI HTML fix '"), '--title AI HTML fix <ts>');

  // home pills
  let r = await get('/');
  add('T2 home 200 + whatisthis', r.status === 200 && r.body.includes('whatisthis') && r.body.includes('hubToken'), 'status=' + r.status);

  // html check settles clean
  let d = null, t0 = Date.now();
  while (Date.now() - t0 < 45000) {
    r = await get('/api/html-check?history=5');
    try { d = JSON.parse(r.body); } catch (e) { d = null; }
    if (d && !d.running && d.history && d.history.open === 0) break;
    await sleep(4000);
  }
  add('T3 html check open=0 after cleanup', !!(d && d.history && d.history.open === 0), 'open=' + (d && d.history && d.history.open) + ' running=' + (d && d.running));
  add('T4 no auto-fix spawned (clean)', !!(d && d.ai_fix && d.ai_fix.running === false), 'ai_fix.running=' + (d && d.ai_fix && d.ai_fix.running));

  // fresh security report (boot scan after restart, probes removed)
  const since = Date.now() - 240000;
  t0 = Date.now();
  let fresh = null;
  while (Date.now() - t0 < 90000) {
    r = await get('/api/security-scan');
    try { d = JSON.parse(r.body); } catch (e) { d = null; }
    if (d && !d.running && d.report && Date.parse(d.report.scanned_at) >= since) { fresh = d.report; break; }
    await sleep(4000);
  }
  add('T5 fresh boot security report', !!(fresh && fresh.scanned_files > 0), fresh ? ('scanned=' + fresh.scanned_files + ' crit=' + fresh.critical + ' high=' + fresh.high) : 'not fresh yet');
  add('T6 clean after probe removal', !!(fresh && fresh.critical === 0 && fresh.high === 0), fresh ? ('crit=' + fresh.critical + ' high=' + fresh.high + ' actions=' + JSON.stringify(fresh.actions)) : '');
  add('T7 autoruns listed', !!(fresh && Array.isArray(fresh.autoruns)), 'count=' + (fresh && fresh.autorun_count));

  r = await get('/security-scan');
  add('T8 security page 200', r.status === 200 && r.body.includes('scan + fix'), 'status=' + r.status);
  r = await get('/hub');
  add('T9 hub card', r.status === 200 && r.body.includes('Security Scan'), 'status=' + r.status);

  console.log('');
  let pass = 0;
  for (const c of checks) {
    console.log((c.ok ? 'PASS' : 'FAIL') + ' | ' + c.name + ' | ' + (c.info || ''));
    if (c.ok) pass++;
  }
  console.log('');
  console.log('RESULT ' + pass + '/' + checks.length + (pass === checks.length ? ' ALL_PASS' : ' HAS_FAIL'));
  process.exit(pass === checks.length ? 0 : 1);
})();

// time: real 2026-12-16T04:04:05.393Z  |  warped 2026-12-16T04:04:28.514Z (+00:00:14.906)  |  5.0x  |  saved 14.906s  |  real 00:00:07.453  |  modelled 00:00:22.359  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
