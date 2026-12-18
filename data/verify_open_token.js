'use strict';
const http = require('node:http');
const TOKEN = 'sara-580e0344403d852b3eed9c209c1739ba';
let pass = 0, fail = 0;
function ok(n, c, d) {
  if (c) { pass++; console.log('PASS ' + n + (d ? ' · ' + d : '')); }
  else { fail++; console.log('FAIL ' + n + (d ? ' · ' + d : '')); }
}
function req(method, p, headers) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: 80, path: p, method, family: 4, headers: headers || {} }, res => {
      let b = ''; res.on('data', c => b += c); res.on('end', () => resolve({ status: res.statusCode, body: b }));
    });
    r.on('error', reject); r.setTimeout(8000, () => r.destroy(new Error('timeout'))); r.end();
  });
}
(async () => {
  // 1 token check
  const chk = await req('GET', '/token/check?t=' + encodeURIComponent(TOKEN));
  let cj = null; try { cj = JSON.parse(chk.body); } catch (e) {}
  ok('T1 token active', chk.status === 200 && cj && cj.valid === true, 'reason=' + (cj && cj.reason));

  // 2 public no-token 401 on fileAuth pages
  const pages = ['/hub', '/tools', '/bot', '/whoisthis', '/ide', '/system', '/mail'];
  for (const p of pages) {
    const r = await req('GET', p, { 'X-Forwarded-For': '203.0.113.77' });
    if (p === '/mail') ok('T2 ' + p + ' public', r.status === 200, 'status=' + r.status);
    else ok('T2 ' + p + ' public no-token 401', r.status === 401, 'status=' + r.status);
  }

  // 3 public WITH token → 200
  for (const p of ['/hub', '/tools', '/bot', '/whoisthis', '/ide', '/system', '/mail']) {
    const r = await req('GET', p + '?token=' + encodeURIComponent(TOKEN), { 'X-Forwarded-For': '203.0.113.78' });
    ok('T3 ' + p + ' public with-token 200', r.status === 200, 'status=' + r.status);
  }

  // 4 HTML injects __SARA_TOKEN__
  const hub = await req('GET', '/hub?token=' + encodeURIComponent(TOKEN), { 'X-Forwarded-For': '203.0.113.79' });
  ok('T4 hub injects token boot', hub.status === 200 && hub.body.includes('__SARA_TOKEN__') && hub.body.includes(TOKEN), 'len=' + hub.body.length);

  const tools = await req('GET', '/tools?token=' + encodeURIComponent(TOKEN), { 'X-Forwarded-For': '203.0.113.80' });
  ok('T5 tools injects token boot', tools.status === 200 && tools.body.includes('__SARA_TOKEN__'), 'len=' + tools.body.length);

  // 5 hub links carry token when opened with token (href builder present)
  ok('T6 hub href builder', hub.body.includes('function href') && hub.body.includes('token='));

  // 6 x-web-token header works
  const hdr = await req('GET', '/tools', { 'X-Forwarded-For': '203.0.113.81', 'x-web-token': TOKEN });
  ok('T7 x-web-token header 200', hdr.status === 200, 'status=' + hdr.status);

  // 7 API with token from public
  const api = await req('GET', '/tools/health?token=' + encodeURIComponent(TOKEN), { 'X-Forwarded-For': '203.0.113.82' });
  ok('T8 tools health with token', api.status === 200, 'status=' + api.status);

  // 8 invalid token still 401
  const bad = await req('GET', '/tools?token=sara-deadbeef', { 'X-Forwarded-For': '203.0.113.83' });
  ok('T9 invalid token 401', bad.status === 401, 'status=' + bad.status);

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  console.log(fail === 0 ? 'OPEN_TOKEN_OK' : 'OPEN_TOKEN_FAIL=' + fail);
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });

// time: real 2026-12-16T04:04:06.552Z  |  warped 2026-12-16T04:04:31.993Z (+00:00:17.225)  |  5.0x  |  saved 17.225s  |  real 00:00:08.612  |  modelled 00:00:25.837  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
