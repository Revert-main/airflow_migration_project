'use strict';
/* verify YouTube search (limit=12) is oEmbed-validated */
const http = require('node:http');

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      host: '127.0.0.1',
      port: 80,
      path,
      method,
      family: 4,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}
    }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(buf); } catch (e) { /* plain */ }
        resolve({ status: res.statusCode, body: buf, json });
      });
    });
    req.on('error', reject);
    req.setTimeout(60000, () => { req.destroy(new Error('timeout')); });
    if (data) req.write(data);
    req.end();
  });
}

function ok(cond, label, detail) {
  if (!cond) {
    console.log('FAIL · ' + label + (detail ? ' · ' + detail : ''));
    process.exitCode = 1;
    return false;
  }
  console.log('OK · ' + label + (detail ? ' · ' + detail : ''));
  return true;
}

async function main() {
  await request('GET', '/tools/health');
  const r = await request('GET', '/api/whoisthis/web?q=lofi&type=youtube&limit=12');
  const items = (r.json && r.json.items) || [];
  ok(r.status === 200 && r.json && r.json.ok, 'youtube search ok', 'status=' + r.status);
  ok(r.json && r.json.validated === true, 'validated flag', 'validated=' + (r.json && r.json.validated));
  ok(r.json && r.json.source === 'youtube+oembed', 'source youtube+oembed', 'source=' + (r.json && r.json.source));
  ok(items.length >= 5 && items.length <= 12, 'count in [5,12]', 'n=' + items.length);
  ok(items.every(x => x.id && /^[A-Za-z0-9_-]{11}$/.test(x.id)), 'ids are 11-char');
  ok(items.every(x => x.embeddable === true), 'all embeddable=true',
    'flags=' + items.map(x => x.embeddable ? 1 : 0).join(','));
  console.log(process.exitCode ? 'YT12_FAIL' : 'YT12_OK');
  process.exit(process.exitCode || 0);
}
main().catch(e => { console.error(e); process.exit(1); });

// time: real 2026-12-16T04:04:06.594Z  |  warped 2026-12-16T04:04:32.119Z (+00:00:17.309)  |  5.0x  |  saved 17.309s  |  real 00:00:08.654  |  modelled 00:00:25.963  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
