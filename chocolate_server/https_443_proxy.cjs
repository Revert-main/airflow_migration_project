// https_443_proxy.cjs - HTTPS front for the portal on :443.
// The portal itself (server.cjs) speaks plain HTTP on :80 and is reached
// from every LAN address and from the VMware VMnet8 NAT (192.168.196.1).
// Browsers and tools that open https://<host-ip>/ got "actively refused"
// because nothing listened on 443. This tiny proxy terminates TLS with the
// self-signed cert in tls\\ and forwards everything to 127.0.0.1:80,
// including websocket upgrades. It owns no logic of its own: the portal
// behind it decides every answer, exactly like the :8096 public bridge.
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const net = require('net');

const TLS_DIR = path.join(__dirname, 'tls');
const CERT = path.join(TLS_DIR, 'cert.pem');
const KEY = path.join(TLS_DIR, 'key.pem');
const UPSTREAM_HOST = '127.0.0.1';
const UPSTREAM_PORT = 80;
const LISTEN_PORT = 443;
const HEALTH_PATH = '/__https_health';

function stamp() { return new Date().toISOString(); }

let tlsOpts;
try {
  tlsOpts = {
    cert: fs.readFileSync(CERT),
    key: fs.readFileSync(KEY),
  };
} catch (e) {
  console.error(stamp() + ' https-443: cannot read tls\\cert.pem/key.pem (' + e.message + ')');
  process.exit(1);
}

const server = https.createServer(tlsOpts, (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === HEALTH_PATH) {
    const body = JSON.stringify({ ok: true, service: 'https-443', upstream: UPSTREAM_HOST + ':' + UPSTREAM_PORT });
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
    return;
  }

  /* The portal restarts on its own (watchdog, start_all, memory pressure) and
     during that window :80 answers ECONNREFUSED for a second or two - measured
     2026-12-12: the 502 "upstream unreachable" the owner saw was exactly this,
     not a wrong address. Loopback stays the right upstream (same machine, no
     dependence on whichever LAN IP is active today); a short bounded retry
     rides out the restart instead of failing the browser. GET/HEAD only: a
     streamed request body is consumed by the first attempt and cannot be
     replayed safely. */
  const RETRYABLE = ['ECONNREFUSED', 'ECONNRESET', 'EPIPE'];

  function forward(attempt) {
    const hdrs = Object.assign({}, req.headers);
    hdrs['x-forwarded-proto'] = 'https';
    hdrs['x-forwarded-host'] = req.headers.host || '';
    const xffNow = req.headers['x-forwarded-for'];
    const remoteNow = req.socket.remoteAddress || '';
    hdrs['x-forwarded-for'] = xffNow ? (xffNow + ', ' + remoteNow) : remoteNow;
    const up = http.request(
      { host: UPSTREAM_HOST, port: UPSTREAM_PORT, method: req.method, path: req.url, headers: hdrs },
      (upRes) => {
        res.writeHead(upRes.statusCode || 502, upRes.headers);
        upRes.pipe(res);
      }
    );
    up.on('error', (e) => {
      const canRetry = attempt < 2 && RETRYABLE.includes(e.code) &&
        (req.method === 'GET' || req.method === 'HEAD');
      if (canRetry && !res.headersSent) {
        const delay = 400 * (attempt + 1);
        console.error(stamp() + ' https-443: upstream ' + UPSTREAM_HOST + ':' + UPSTREAM_PORT +
          ' ' + (e.code || e.message) + ', retry ' + (attempt + 1) + '/2 in ' + delay + 'ms');
        setTimeout(() => forward(attempt + 1), delay);
        return;
      }
      if (!res.headersSent) {
        const body = JSON.stringify({ ok: false, error: 'upstream ' + UPSTREAM_HOST + ':' + UPSTREAM_PORT + ' unreachable: ' + e.message });
        res.writeHead(502, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
        res.end(body);
      } else {
        res.destroy();
      }
    });
    if (attempt > 0 || req.readableEnded) up.end();  // replay: body already consumed/empty
    else req.pipe(up);
  }
  forward(0);
});

// Websocket / upgrade passthrough: open a raw tunnel to the portal.
server.on('upgrade', (req, socket, head) => {
  const up = net.connect(UPSTREAM_PORT, UPSTREAM_HOST, () => {
    const lines = [req.method + ' ' + req.url + ' HTTP/1.1'];
    for (const name of Object.keys(req.headers)) {
      lines.push(name + ': ' + req.headers[name]);
    }
    lines.push('', '');
    up.write(lines.join('\r\n'));
    if (head && head.length) up.write(head);
    up.pipe(socket);
    socket.pipe(up);
  });
  up.on('error', () => socket.destroy());
  socket.on('error', () => up.destroy());
});

server.on('error', (e) => {
  console.error(stamp() + ' https-443: server error ' + e.code + ' ' + e.message);
  if (e.code === 'EADDRINUSE') process.exit(1);
});

server.listen(LISTEN_PORT, '0.0.0.0', () => {
  console.log(stamp() + ' listening 0.0.0.0:' + LISTEN_PORT + ' -> ' + UPSTREAM_HOST + ':' + UPSTREAM_PORT + ' (https, cert tls\\cert.pem)');
});
