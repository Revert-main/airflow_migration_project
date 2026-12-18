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
function post(p) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: 80, path: p, method: 'POST' }, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: b }));
    });
    r.on('error', (e) => resolve({ status: 0, body: e.message }));
    r.end();
  });
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function rd(p) { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return ''; } }
function findFile(dir, name) {
  let stack = [dir], found = [];
  while (stack.length) {
    const d = stack.pop();
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { continue; }
    for (const e of ents) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.name === name) found.push(full);
    }
  }
  return found;
}

(async () => {
  // ===== Task F: no user tracking left in code =====
  const server = rd(path.join(ROOT, 'chocolate_server', 'server.cjs'));
  add('F1 reqMeta neutered', server.includes('function reqMeta() {') && server.includes('return {}; // privacy'), 'reqMeta returns {}');
  add('F2 no user-agent capture', !server.includes('user-agent'), 'server.cjs has no user-agent reads');
  add('F3 no logUsage recording', server.includes('return null; // privacy: usage tracking removed'), 'logUsage no-op');
  add('F4 no ip/ua in ledger blocks', server.includes("'WEB_TOKEN_PRIVATE', 'BLOCK', 'LAN-only route'") && !/ledger\('WEB_TOKEN_PRIVATE', 'BLOCK', ip\)/.test(server), 'ledger IP stripped');
  const wi1 = rd(path.join(ROOT, 'chocolate_server', 'whoisthis.cjs'));
  const wi2 = rd(path.join(ROOT, 'bot_vscode_sim', 'workspace', 'chocolate_server', 'whoisthis.cjs'));
  add('F5 no machine fingerprint (main)', wi1.includes('anonFp') && !wi1.includes('os.hostname(), os.platform()'), 'random anon id');
  add('F6 no machine fingerprint (copy)', wi2.includes('anonFp') && !wi2.includes('os.hostname(), os.platform()'), 'random anon id');
  const ftp = rd(path.join(ROOT, 'chocolate_server', 'ftp_server.cjs'));
  add('F7 ftp logs no IP', !ftp.includes('remoteAddress'), 'ftp_server clean');
  const histFiles = ['login_history.json', 'usage_history.json', 'register_history.json'];
  const remaining = histFiles.filter(f => fs.existsSync('E:\\whoisthis_db\\portal\\' + f));
  add('F8 tracking files deleted', remaining.length === 0, remaining.length ? 'still present: ' + remaining.join(',') : 'all 3 removed');
  const gs = rd(path.join(ROOT, 'pages', 'gs.html'));
  add('F9 pills clickable links', rd(path.join(ROOT, 'pages', 'whatisthis.html')).includes("'<a class=\"pill '") || rd(path.join(ROOT, 'pages', 'whatisthis.html')).includes('a.pill:hover'), 'home live services use <a>');

  // ===== Task G: security scanner =====
  let r = await get('/security-scan');
  add('G1 /security-scan page', r.status === 200 && r.body.includes('SEC'), 'status=' + r.status);
  let d = null, t0 = Date.now();
  while (Date.now() - t0 < 120000) {
    r = await get('/api/security-scan');
    try { d = JSON.parse(r.body); } catch (e) { d = null; }
    if (d && d.ok && !d.running && d.report) break;
    await sleep(4000);
  }
  add('G2 boot scan report ready', !!(d && d.ok && d.report && d.report.scanned_files > 0), 'scanned=' + (d && d.report && d.report.scanned_files) + ' running=' + (d && d.running));
  const rep = (d && d.report) || {};
  add('G3 autoruns enumerated', Array.isArray(rep.autoruns), 'autorun_count=' + rep.autorun_count);
  const findings = rep.findings || [];
  const probeHtml = findings.find(f => /_sec_probe\.html$/.test(f.file) && f.rule === 'analytics');
  add('G4 tracker in user file detected', !!probeHtml, probeHtml ? (probeHtml.file + ':' + probeHtml.line + ' action=' + probeHtml.action) : 'analytics finding missing');
  add('G5 tracker line stripped', probeHtml && probeHtml.action === 'stripped', 'action=' + (probeHtml && probeHtml.action));
  const afterProbe = rd(path.join(ROOT, 'uploads', '_sec_probe.html'));
  add('G6 probe file actually clean', afterProbe.length > 0 && !afterProbe.includes('google-analytics.com'), 'probe.html content cleaned');
  const probePs = findings.find(f => /_sec_probe\.ps1$/.test(f.file) && f.sev === 'critical');
  add('G7 critical decoy detected', !!probePs, probePs ? (probePs.rule + ' action=' + probePs.action) : 'ps1 finding missing');
  add('G8 critical file quarantined', probePs && probePs.action === 'quarantined' && !fs.existsSync(path.join(ROOT, 'uploads', '_sec_probe.ps1')), 'uploads\\_sec_probe.ps1 removed=' + !fs.existsSync(path.join(ROOT, 'uploads', '_sec_probe.ps1')));
  const quarantined = findFile(path.join(ROOT, 'data', 'quarantine'), '_sec_probe.ps1');
  add('G9 quarantine copy exists', quarantined.length > 0, quarantined[0] || 'not found');
  add('G10 action summary', (rep.actions && rep.actions.quarantined || 0) >= 1 && (rep.actions && rep.actions.stripped || 0) >= 1, JSON.stringify(rep.actions || {}));

  // manual scan-only trigger (after report asserts so they see the boot report)
  r = await post('/api/security-scan/run?fix=0');
  let m = {};
  try { m = JSON.parse(r.body); } catch (e) {}
  add('G11 manual run accepted', r.status === 200 && m.started === true, 'status=' + r.status + ' started=' + m.started + ' reason=' + (m.reason || ''));
  if (m.started) {
    t0 = Date.now();
    while (Date.now() - t0 < 120000) {
      r = await get('/api/security-scan');
      try { d = JSON.parse(r.body); } catch (e) { d = null; }
      if (d && d.ok && !d.running) break;
      await sleep(4000);
    }
    add('G12 manual scan-only finishes clean', !!(d && d.report && d.report.fix_enabled === false && d.report.trigger === 'manual'), 'fix_enabled=' + (d && d.report && d.report.fix_enabled) + ' trigger=' + (d && d.report && d.report.trigger));
  } else {
    add('G12 manual scan-only finishes clean', false, 'run not started');
  }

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

// time: real 2026-12-16T04:04:06.494Z  |  warped 2026-12-16T04:04:31.819Z (+00:00:17.110)  |  5.0x  |  saved 17.110s  |  real 00:00:08.554  |  modelled 00:00:25.664  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
