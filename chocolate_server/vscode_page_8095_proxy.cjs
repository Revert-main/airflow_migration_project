'use strict';
/* 8095 serves the portal's /vscode management page, NOT code-server.
 *
 * code-server stays on 127.0.0.1:8090 (local machine only). The old 8095
 * process was a raw TCP relay to 8090; that gave LAN clients the editor but
 * meant both ports showed the same page. This HTTP-level proxy forwards to
 * the portal on :80 and maps "/" to "/vscode", so the page's same-origin
 * /api/vscode/* and /pages/* assets keep working from the LAN.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const LISTEN_PORT = 8095;
const PORTAL_HOST = '127.0.0.1';
const PORTAL_PORT = 80;
const LOG = path.join(__dirname, 'logs', 'vscode_page_8095_proxy.log');
const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'transfer-encoding',
                            'upgrade', 'proxy-authenticate', 'proxy-authorization',
                            'te', 'trailer']);

function note(message) {
  const line = new Date().toISOString() + ' ' + message + '\n';
  try {
    fs.mkdirSync(path.dirname(LOG), { recursive: true });
    fs.appendFileSync(LOG, line);
  } catch (_) { /* logging must never break the proxy */ }
  process.stdout.write(line);
}

function cleanHeaders(headers) {
  const out = {};
  for (const [key, value] of Object.entries(headers || {})) {
    if (!HOP_BY_HOP.has(key.toLowerCase()) && value !== undefined) out[key] = value;
  }
  return out;
}

const server = http.createServer((req, res) => {
  if ((req.url || '').split('?')[0] === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ok 8095');
    return;
  }
  let target = req.url || '/';
  try {
    const parsed = new URL(target, 'http://localhost');
    if (parsed.pathname === '/' || parsed.pathname === '') {
      target = '/vscode' + parsed.search;
    }
  } catch (_) { /* keep the raw path; the portal will answer 400 if it is invalid */ }

  const headers = cleanHeaders(req.headers);
  headers.host = PORTAL_HOST + ':' + PORTAL_PORT;

  const upstream = http.request({
    host: PORTAL_HOST,
    port: PORTAL_PORT,
    method: req.method,
    path: target,
    headers,
  }, (up) => {
    res.writeHead(up.statusCode || 502, cleanHeaders(up.headers));
    up.pipe(res);
  });

  /* The portal boot runs mail/security/sync scans and can be busy for ~30s;
     a 20s timeout made healthy /vscode requests fail as 502. */
  upstream.setTimeout(60000, () => upstream.destroy(new Error('portal upstream timeout')));
  upstream.on('error', (err) => {
    note('upstream ' + PORTAL_HOST + ':' + PORTAL_PORT + target + ' failed: ' + err.message);
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('portal upstream unavailable\n');
  });
  req.pipe(upstream);
});

server.on('clientError', (err, socket) => {
  note('client error: ' + err.message);
  try { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); } catch (_) {}
});

server.listen(LISTEN_PORT, '0.0.0.0', () => {
  note('listening 0.0.0.0:' + LISTEN_PORT + ' -> ' + PORTAL_HOST + ':' + PORTAL_PORT + '/vscode');
});
