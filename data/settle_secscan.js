const http = require('http');
function req(method, path) {
  return new Promise(res => {
    const r = http.request({ host: '127.0.0.1', port: 80, method, path, timeout: 180000 }, x => {
      let b = ''; x.on('data', d => b += d); x.on('end', () => res({ s: x.statusCode, b }));
    });
    r.on('error', e => res({ s: 0, b: e.message }));
    r.on('timeout', () => { r.destroy(); res({ s: 0, b: 'timeout' }); });
    r.end();
  });
}
function get(p) { return req('GET', p); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const st = await get('/api/security-scan');
  let d = null;
  try { d = JSON.parse(st.b); } catch (e) {}
  console.log('before: running=' + (d && d.running) + ' scanned_at=' + (d && d.report && d.report.scanned_at));

  if (!(d && d.running)) {
    const run = await req('POST', '/api/security-scan/run');
    console.log('trigger POST /api/security-scan/run -> ' + run.s);
  }

  const t0 = Date.now();
  while (Date.now() - t0 < 240000) {
    await sleep(5000);
    const r = await get('/api/security-scan');
    try { d = JSON.parse(r.b); } catch (e) { d = null; }
    if (d && !d.running && d.report) {
      console.log('done: scanned=' + d.report.scanned_files +
        ' crit=' + d.report.critical + ' high=' + d.report.high +
        ' autoruns=' + d.report.autorun_count +
        ' scanned_at=' + d.report.scanned_at);
      console.log((d.report.critical === 0 && d.report.high === 0) ? 'SCAN_CLEAN' : 'SCAN_HAS_ISSUES');
      return;
    }
    console.log('  waiting... running=' + (d && d.running) + ' elapsed=' + Math.round((Date.now() - t0) / 1000) + 's');
  }
  console.log('TIMEOUT');
  process.exit(1);
})();

// time: real 2026-12-16T04:04:06.131Z  |  warped 2026-12-16T04:04:30.730Z (+00:00:16.383)  |  5.0x  |  saved 16.383s  |  real 00:00:08.191  |  modelled 00:00:24.574  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
