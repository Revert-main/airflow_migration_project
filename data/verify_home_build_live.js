const http = require('http');
function get(path, headers) {
  return new Promise((resolve) => {
    const req = http.get({ hostname: '127.0.0.1', port: 80, path, family: 4, timeout: 8000, headers: headers || {} }, r => {
      let b = '';
      r.on('data', d => b += d);
      r.on('end', () => resolve({ status: r.statusCode, body: b }));
    });
    req.on('error', e => resolve({ status: 0, body: String(e) }));
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'timeout' }); });
  });
}
(async () => {
  let ok = true;
  const html = await get('/');
  console.log(html.status === 200 ? 'PASS' : 'FAIL', 'GET / status=' + html.status);
  if (html.status !== 200) ok = false;
  const need = [
    ['id buildPct', 'id="buildPct"'],
    ['id progLabel', 'id="progLabel"'],
    ['id progFill', 'id="progFill"'],
    ['id progTh', 'id="progTh"'],
    ['id progEn', 'id="progEn"'],
    ['id footPct', 'id="footPct"'],
    ['id footPctTh', 'id="footPctTh"'],
    ['id footPctEn', 'id="footPctEn"'],
    ['id progLive', 'id="progLive"'],
    ['Thai construction', 'ระบบกำลังสร้าง'],
    ['EN open preview', 'open preview before launch'],
    ['loadBuild live', 'loadBuild'],
    ['api/tododata', '/api/tododata'],
    ['showBuild sets progTh', "set('progTh'"],
    ['showBuild sets progEn', "set('progEn'"],
    ['poll interval', 'setInterval(loadBuild'],
    ['fallback 5%', 'BUILD_PCT_FALLBACK = 5'],
  ];
  for (const [n, s] of need) {
    const hit = html.body.indexOf(s) !== -1;
    console.log(hit ? 'PASS' : 'FAIL', n);
    if (!hit) ok = false;
  }

  const tok = 'sara-580e0344403d852b3eed9c209c1739ba';
  const td = await get('/api/tododata?token=' + encodeURIComponent(tok));
  console.log(td.status === 200 ? 'PASS' : 'FAIL', 'GET /api/tododata status=' + td.status);
  if (td.status !== 200) ok = false;
  let d = {};
  try { d = JSON.parse(td.body); } catch (e) { ok = false; console.log('FAIL tododata json'); }
  console.log(d.percent != null ? 'PASS' : 'FAIL', 'percent=' + d.percent);
  if (d.percent == null) ok = false;
  const kit = await get('/sara-kit.js');
  const kitHit = kit.status === 200 && kit.body.indexOf('system under construction · ') !== -1 && kit.body.indexOf('/api/tododata') !== -1;
  console.log(kitHit ? 'PASS' : 'FAIL', 'sara-kit banner live status=' + kit.status);
  if (!kitHit) ok = false;

  console.log(ok ? 'HOME_BUILD_LIVE_OK' : 'HOME_BUILD_LIVE_FAIL');
  process.exit(ok ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.507Z  |  warped 2026-12-16T04:04:31.858Z (+00:00:17.135)  |  5.0x  |  saved 17.135s  |  real 00:00:08.567  |  modelled 00:00:25.702  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
