// Verify bugs API on :80
const http = require('http');
const HOST = '127.0.0.1';
const PORT = 80;

function request(method, urlPath, bodyObj) {
  return new Promise((resolve) => {
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    const headers = { Host: HOST };
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request({
      host: HOST, port: PORT, path: urlPath, method, headers, family: 4, timeout: 30000
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) {}
        resolve({ status: res.statusCode, body: data, json });
      });
    });
    req.on('error', () => resolve({ status: 0, body: '', json: null }));
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: '', json: null }); });
    if (payload) req.write(payload);
    req.end();
  });
}

async function main() {
  let fail = 0;
  const ok = (label, cond, detail) => {
    if (cond) console.log('OK  ' + label + (detail ? ' · ' + detail : ''));
    else { fail++; console.log('ERR ' + label + (detail ? ' · ' + detail : '')); }
  };

  // warmup
  for (let i = 0; i < 3; i++) {
    const w = await request('GET', '/tools/health');
    if (w.status === 200) break;
    await new Promise((r) => setTimeout(r, 800));
  }

  const list = await request('GET', '/api/bugs');
  ok('GET /api/bugs', list.status === 200 && list.json && list.json.ok === true,
    'status=' + list.status + ' open=' + (list.json && list.json.stats && list.json.stats.open));

  const report = await request('POST', '/api/bugs', {
    title: 'verify probe bug',
    detail: 'created by data/verify_bugs_api.js',
    source: 'verify',
    severity: 'low'
  });
  const bugId = report.json && report.json.id;
  ok('POST /api/bugs', report.status === 200 && report.json && report.json.ok === true,
    'id=' + bugId);

  // re-report → same fingerprint, occurrences++
  const report2 = await request('POST', '/api/bugs', {
    title: 'verify probe bug',
    source: 'verify',
    severity: 'low'
  });
  ok('POST /api/bugs dedupe', report2.status === 200 && report2.json && report2.json.id === bugId,
    'id2=' + (report2.json && report2.json.id));

  if (bugId) {
    const fix = await request('POST', '/api/bugs/' + bugId + '/fix', { note: 'verify auto-fix mark' });
    ok('POST /api/bugs/:id/fix', fix.status === 200 && fix.json && fix.json.ok === true,
      'status=' + fix.status);

    const after = await request('GET', '/api/bugs?status=fixed');
    const found = after.json && Array.isArray(after.json.bugs) && after.json.bugs.some((b) => b.id === bugId);
    ok('GET /api/bugs?status=fixed', after.status === 200 && found, 'found=' + !!found);
  }

  const run = await request('POST', '/api/bugs/auto-fix', {});
  const logStr = run.json && Array.isArray(run.json.log) ? run.json.log.join('\n') : '';
  ok('POST /api/bugs/auto-fix',
    run.status === 200 && run.json && run.json.ok === true && /AUTO_FIX done/.test(logStr),
    'found=' + (run.json && run.json.last_run && run.json.last_run.found) +
    ' fixed=' + (run.json && run.json.last_run && run.json.last_run.fixed));

  console.log(fail === 0 ? 'BUGS_API_OK' : 'BUGS_API_FAIL fail=' + fail);
  process.exit(fail === 0 ? 0 : 1);
}

main();

// time: real 2026-12-16T04:04:06.476Z  |  warped 2026-12-16T04:04:31.764Z (+00:00:17.072)  |  5.0x  |  saved 17.072s  |  real 00:00:08.536  |  modelled 00:00:25.608  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
