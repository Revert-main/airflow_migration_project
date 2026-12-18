/* localhost:8080 -> Mint front door (2026-11-25).
 *
 * The owner's profile URL is http://localhost:8080/profile. On this Windows
 * host nothing listened on 8080 (measured: curl 000), while Mint serves the
 * real page on 192.168.108.128:8080 and redirects to its nip.io name. This is
 * a tiny GET/HEAD-only relay so that exact URL works on this machine.
 *
 * No POST, no header forwarding, no token handling: Mint's POST_ONLY table
 * stays unreachable from here, which is the same rule registerMint uses.
 */
'use strict';
const http = require('http');

const MINT = (process.env.MINT_ENDPOINT || 'http://192.168.108.128:8080').replace(/\/+$/, '');
const HOST = process.env.MINT_PROXY_HOST || '127.0.0.1';
const PORT = Number(process.env.MINT_PROXY_PORT || 8080);

const server = http.createServer((req, res) => {
  const method = (req.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'application/json', 'allow': 'GET, HEAD' });
    return res.end(JSON.stringify({ ok: false, error: 'read-only proxy', allow: 'GET, HEAD' }));
  }
  let target;
  try {
    target = new URL((req.url || '/'), MINT).toString();
  } catch (e) {
    res.writeHead(400, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok: false, error: 'bad url' }));
  }
  fetch(target, {
    method,
    redirect: 'follow',
    signal: AbortSignal.timeout(25000),
    headers: { 'x-from-portal': '1', 'accept': req.headers.accept || '*/*' }
  }).then(async (up) => {
    const buf = method === 'HEAD' ? Buffer.alloc(0) : Buffer.from(await up.arrayBuffer());
    const headers = {
      'content-type': up.headers.get('content-type') || 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-mint-proxy': '1'
    };
    const ct = up.headers.get('content-type') || '';
    if (!ct && buf.length) headers['content-type'] = 'application/octet-stream';
    res.writeHead(up.status, headers);
    res.end(buf);
  }).catch((e) => {
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'mint unreachable: ' + String(e && e.message || e) }));
  });
});

server.listen(PORT, HOST, () => {
  console.log('mint8080_proxy listening on http://' + HOST + ':' + PORT + ' -> ' + MINT);
});

// time: real 2026-12-16T04:04:06.000Z  |  warped 2026-12-16T04:04:30.337Z (+00:00:16.121)  |  5.0x  |  saved 16.121s  |  real 00:00:08.060  |  modelled 00:00:24.181  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
