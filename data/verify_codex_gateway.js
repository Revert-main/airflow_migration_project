'use strict';
const http = require('node:http');
const TOK = 'cr_3JegrHMRPzlMHMqzhKckiLryfUr';

function req(path, method, headers, body) {
  return new Promise((resolve) => {
    const r = http.request({
      host: '127.0.0.1', port: 80, path, method: method || 'GET', headers: headers || {}
    }, (x) => {
      let b = '';
      x.on('data', (c) => b += c);
      x.on('end', () => resolve({
        s: x.statusCode,
        ct: x.headers['content-type'] || '',
        body: b
      }));
    });
    r.on('error', (e) => resolve({ s: 0, ct: '', body: e.message }));
    r.setTimeout(8000, () => r.destroy(new Error('timeout')));
    if (body) r.write(body);
    r.end();
  });
}

let pass = 0, fail = 0;
function ok(n, c, d) {
  if (c) { pass++; console.log('PASS ' + n + (d ? ' · ' + d : '')); }
  else { fail++; console.log('FAIL ' + n + (d ? ' · ' + d : '')); }
}

(async () => {
  const pub = { 'X-Forwarded-For': '203.0.113.99' };
  const html = { Accept: 'text/html,application/xhtml+xml' };
  const api = { Accept: '*/*' };

  // LAN free
  const lan = await req('/codex');
  ok('codex LAN 200', lan.s === 200 && lan.ct.includes('text/html'), 'status=' + lan.s);

  // internet no token → 401 HTML gate (fileAuth), not privateOnly 403
  const g1 = await req('/codex', 'GET', { ...pub, ...html });
  ok('codex pub no-tok 401 HTML', g1.s === 401 && g1.ct.includes('text/html') && g1.body.includes('Token required'),
    'status=' + g1.s + ' ct=' + g1.ct.slice(0, 24) + ' head=' + g1.body.replace(/\s+/g, ' ').slice(0, 80));

  // internet with token → 200
  const g2 = await req('/codex?token=' + TOK, 'GET', { ...pub, ...html });
  ok('codex pub+tok 200', g2.s === 200 && g2.ct.includes('text/html'), 'status=' + g2.s);
  ok('codex injects token boot', g2.body.includes('__SARA_TOKEN__') || g2.body.includes('saraWebToken'), 'has boot');

  // APIs with token
  const t = await req('/codex/tree?token=' + TOK, 'GET', { ...pub, ...api });
  ok('codex/tree pub+tok 200', t.s === 200, 'status=' + t.s + ' body=' + t.body.slice(0, 80));

  const rd = await req('/codex/read?path=pages/codex.html&token=' + TOK, 'GET', { ...pub, ...api });
  ok('codex/read pub+tok 200', rd.s === 200, 'status=' + rd.s);

  const saveBody = JSON.stringify({ path: 'pages/__codex_pub_probe.txt', content: 'pub-ok\n' });
  const sv = await req('/codex/save?token=' + TOK, 'POST', {
    ...pub, ...api, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(saveBody)
  }, saveBody);
  ok('codex/save pub+tok 200', sv.s === 200, 'status=' + sv.s + ' body=' + sv.body.slice(0, 100));

  const delBody = JSON.stringify({ path: 'pages/__codex_pub_probe.txt' });
  const del = await req('/codex/delete?token=' + TOK, 'POST', {
    ...pub, ...api, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(delBody)
  }, delBody);
  ok('codex/delete pub+tok 200', del.s === 200, 'status=' + del.s);

  // APIs no token → 401 JSON
  const t0 = await req('/codex/tree', 'GET', { ...pub, ...api });
  ok('codex/tree pub no-tok 401', t0.s === 401, 'status=' + t0.s + ' body=' + t0.body.slice(0, 80));

  // /lex fileAuth now
  const lx = await req('/lex?token=' + TOK, 'GET', { ...pub, ...html });
  ok('lex pub+tok 200', lx.s === 200, 'status=' + lx.s);

  // /create-token still privateOnly + HTML gate
  const ct = await req('/create-token', 'GET', { ...pub, ...html });
  ok('create-token pub 403 HTML LAN only', ct.s === 403 && ct.ct.includes('text/html') && ct.body.includes('LAN only'),
    'status=' + ct.s + ' ct=' + ct.ct.slice(0, 24) + ' has LAN only=' + ct.body.includes('LAN only'));

  const ctApi = await req('/create-token', 'GET', { ...pub, ...api });
  ok('create-token pub API 403 JSON', ctApi.s === 403 && ctApi.ct.includes('json') && ctApi.body.includes('only accessible from your own network'),
    'status=' + ctApi.s + ' body=' + ctApi.body.slice(0, 100));

  // /token/new still privateOnly (never mint from internet)
  const mintBody = JSON.stringify({ name: 'should-deny' });
  const tn = await req('/token/new', 'POST', {
    ...pub, ...api, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(mintBody)
  }, mintBody);
  ok('token/new pub 403', tn.s === 403, 'status=' + tn.s + ' body=' + tn.body.slice(0, 80));

  // LAN create-token still works (page)
  const lanCt = await req('/create-token');
  ok('create-token LAN 200', lanCt.s === 200, 'status=' + lanCt.s);

  // ide still fileAuth with token (regression)
  const ide = await req('/ide?token=' + TOK, 'GET', { ...pub, ...html });
  ok('ide pub+tok 200', ide.s === 200, 'status=' + ide.s);

  // binary still fileAuth (regression)
  const bin = await req('/binary?token=' + TOK, 'GET', { ...pub, ...html });
  ok('binary pub+tok 200', bin.s === 200, 'status=' + bin.s);

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('CODEX_GATEWAY_FAILED=' + fail); process.exit(1); }
  console.log('CODEX_GATEWAY_OK');
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.482Z  |  warped 2026-12-16T04:04:31.781Z (+00:00:17.083)  |  5.0x  |  saved 17.083s  |  real 00:00:08.542  |  modelled 00:00:25.625  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
