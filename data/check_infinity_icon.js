'use strict';
const http = require('node:http');

function req(path) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: 80, path, method: 'GET', family: 4 }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => resolve({ status: res.statusCode, ct: res.headers['content-type'] || '', body: buf }));
    });
    r.on('error', reject);
    r.setTimeout(15000, () => r.destroy(new Error('timeout')));
    r.end();
  });
}

function ok(cond, label, detail) {
  console.log((cond ? 'OK' : 'FAIL') + ' · ' + label + (detail ? ' · ' + detail : ''));
  if (!cond) process.exitCode = 1;
}

async function main() {
  const svg = await req('/infinity.svg');
  ok(svg.status === 200, 'GET /infinity.svg', 'status=' + svg.status);
  ok((svg.ct || '').includes('image/svg+xml'), 'content-type svg', svg.ct);
  ok(svg.body.includes('<svg') && svg.body.includes('infG'), 'svg has infinity gradient');

  for (const p of ['/logo.svg', '/favicon.svg', '/favicon.ico']) {
    const r = await req(p);
    ok(r.status === 200 && (r.ct || '').includes('image/svg+xml'), 'GET ' + p, 'status=' + r.status + ' ct=' + r.ct);
  }

  const home = await req('/');
  ok(home.status === 200, 'GET / home', 'status=' + home.status);
  ok(home.body.includes('rel="icon"') && home.body.includes('/infinity.svg'), 'home injects icon link');
  ok(home.body.includes('theme-color'), 'home theme-color');

  const hub = await req('/hub');
  ok(hub.status === 200 && hub.body.includes('rel="icon"') && hub.body.includes('/infinity.svg'), 'hub injects icon');

  console.log(process.exitCode ? 'ICON_FAIL' : 'ICON_OK');
  process.exit(process.exitCode || 0);
}
main().catch(e => { console.error(e); process.exit(1); });

// time: real 2026-11-25T08:34:05.042Z  |  warped 2026-11-25T08:34:47.911Z (+00:00:01.587)  |  5.0x  |  saved 1.587s  |  real 00:00:00.794  |  modelled 00:00:02.381  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
