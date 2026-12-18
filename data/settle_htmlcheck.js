const http = require('http');
function get(p) {
  return new Promise(res => {
    const r = http.get({ host: '127.0.0.1', port: 80, path: p }, x => {
      let b = ''; x.on('data', d => b += d); x.on('end', () => res({ s: x.statusCode, b }));
    });
    r.on('error', e => res({ s: 0, b: e.message }));
    r.setTimeout(30000, () => { r.destroy(); res({ s: 0, b: 'timeout' }); });
  });
}
function post(p) {
  return new Promise(res => {
    const r = http.request({ host: '127.0.0.1', port: 80, path: p, method: 'POST' }, x => {
      let b = ''; x.on('data', d => b += d); x.on('end', () => res({ s: x.statusCode, b }));
    });
    r.on('error', e => res({ s: 0, b: e.message }));
    r.end();
  });
}
(async () => {
  const t = await post('/api/html-check/run');
  console.log('trigger run: ' + t.s);
  const t0 = Date.now();
  let d = null;
  while (Date.now() - t0 < 220000) {
    const r = await get('/api/html-check?history=5');
    try { d = JSON.parse(r.b); } catch (e) { d = null; }
    const open = d && d.history ? d.history.open : -1;
    const fix = d && d.ai_fix ? d.ai_fix.running : null;
    if (d && !d.running && open === 0 && fix === false) { console.log('SETTLED YES'); return; }
    await new Promise(z => setTimeout(z, 7000));
  }
  const h = d && d.history ? d.history : {};
  console.log('SETTLED NO open=' + h.open);
  (h.open_issues || []).forEach(x => console.log('  ' + x.file + ' :: ' + x.sev + ' ' + x.msg));
})();

// time: real 2026-12-16T04:04:06.130Z  |  warped 2026-12-16T04:04:30.725Z (+00:00:16.380)  |  5.0x  |  saved 16.380s  |  real 00:00:08.190  |  modelled 00:00:24.570  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
