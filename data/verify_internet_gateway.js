'use strict';
const http = require('node:http');
const TOK = 'cr_3JegrHMRPzlMHMqzhKckiLryfUr';

function req(path, headers) {
  return new Promise((resolve) => {
    const r = http.request({
      host: '127.0.0.1', port: 80, path, method: 'GET', headers: headers || {}
    }, (x) => {
      let b = '';
      x.on('data', (c) => b += c);
      x.on('end', () => resolve({
        s: x.statusCode,
        ct: x.headers['content-type'] || '',
        sc: x.headers['set-cookie'] || [],
        body: b
      }));
    });
    r.on('error', (e) => resolve({ s: 0, ct: '', sc: [], body: e.message }));
    r.setTimeout(6000, () => r.destroy(new Error('timeout')));
    r.end();
  });
}

function summarize(label, r) {
  const gate = r.body.includes('Token required');
  const form = r.body.includes('name="token"');
  const jsonErr = r.body.includes('token required');
  console.log(label, JSON.stringify({
    s: r.s, ct: r.ct.slice(0, 30), sc: r.sc.map((c) => c.split(';')[0]),
    len: r.body.length, gate, form, jsonErr,
    head: r.body.slice(0, 90).replace(/\s+/g, ' ')
  }));
}

(async () => {
  const pub = { 'X-Forwarded-For': '203.0.113.99' };
  const html = { Accept: 'text/html,application/xhtml+xml' };
  const api = { Accept: '*/*' };

  const g1 = await req('/tools', { ...pub, ...html });
  summarize('1 HTML public no-tok', g1);

  const g2 = await req('/tools?token=' + TOK, { ...pub, ...html });
  summarize('2 HTML public with-tok', g2);
  const cookie = g2.sc.map((c) => c.split(';')[0]).join('; ');
  console.log('   cookie=', cookie);

  const g3 = await req('/hub', { ...pub, ...html, Cookie: cookie });
  summarize('3 HTML cookie-only /hub', g3);

  const g4 = await req('/tools/health', { ...pub, ...api, Cookie: cookie });
  summarize('4 API cookie-only', g4);

  const g5 = await req('/tools/health', { ...pub, ...api });
  summarize('5 API no-tok', g5);

  const g6 = await req('/tools?token=sara-deadbeef', { ...pub, ...html });
  summarize('6 HTML bad-tok', g6);

  const g7 = await req('/tools', { ...pub, ...api });
  summarize('7 API/html-accept no-tok json', g7);

  // cookie should let subsequent pages open without ?token=
  const pages = ['/hub', '/tools', '/bot', '/system', '/gs', '/files', '/memory', '/chat', '/ide', '/whoisthis'];
  let hit = 0;
  const bad = [];
  for (const p of pages) {
    const r = await req(p, { ...pub, ...html, Cookie: cookie });
    if (r.s === 200 && r.ct.includes('text/html')) hit++;
    else bad.push(p + '=' + r.s);
  }
  console.log('cookie pages', hit + '/' + pages.length, bad.length ? 'bad=' + bad.join(',') : 'ALL_OK');

  const pass = g1.s === 401 && g1.ct.includes('text/html') && g1.body.includes('Token required')
    && g2.s === 200 && g2.sc.length > 0
    && g3.s === 200
    && g4.s === 200
    && g5.s === 401
    && g6.s === 401 && g6.body.includes('invalid or revoked')
    && g7.s === 401 && g7.ct.includes('json')
    && hit === pages.length;
  console.log(pass ? 'INTERNET_GATEWAY_OK' : 'INTERNET_GATEWAY_FAIL');
  process.exit(pass ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.519Z  |  warped 2026-12-16T04:04:31.894Z (+00:00:17.159)  |  5.0x  |  saved 17.159s  |  real 00:00:08.579  |  modelled 00:00:25.738  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
