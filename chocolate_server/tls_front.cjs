// tls_front.cjs - generic HTTPS front for one local HTTP service.
// Same idea as https_443_proxy.cjs, but the upstream and listen port come
// from the environment so one file can front any service (whatisthis, mode-
// chat, infinity-api, opencode gateway, airflow, ...). The services keep
// their plain-HTTP ports untouched: clients that already speak http:// must
// not break, this only adds an https:// way in.
//
//   TLS_LISTEN_PORT  port to listen on (required, e.g. 8443)
//   UPSTREAM_PORT    plain HTTP port to forward to (required, e.g. 8788)
//   SERVICE_NAME     label used in logs/health (optional)
// or positional: node tls_front.cjs <listenPort> <upstreamPort> [name]
// (argv first so start_all.ps1 can pass args without touching process env)
//
// Cert: reuses chocolate_server\tls\cert.pem + key.pem (self-signed CN=This-Deke).
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const net = require('net');

const argvPort = (s) => parseInt(String(s || '').replace(/^\D+/, ''), 10);
const LISTEN_PORT = argvPort(process.argv[2]) || parseInt(process.env.TLS_LISTEN_PORT || '', 10);
const UPSTREAM_PORT = argvPort(process.argv[3]) || parseInt(process.env.UPSTREAM_PORT || '', 10);
const UPSTREAM_HOST = '127.0.0.1';
const SERVICE = process.argv[4] || process.env.SERVICE_NAME || ('tls-' + LISTEN_PORT);
const HEALTH_PATH = '/__tls_health';

if (!LISTEN_PORT || !UPSTREAM_PORT) {
  console.error('tls_front: TLS_LISTEN_PORT and UPSTREAM_PORT are required');
  process.exit(2);
}

const TLS_DIR = path.join(__dirname, 'tls');
let tlsOpts;
try {
  tlsOpts = {
    cert: fs.readFileSync(path.join(TLS_DIR, 'cert.pem')),
    key: fs.readFileSync(path.join(TLS_DIR, 'key.pem')),
  };
} catch (e) {
  console.error(SERVICE + ': cannot read tls\\cert.pem/key.pem (' + e.message + ')');
  process.exit(1);
}

function stamp() { return new Date().toISOString(); }

const server = https.createServer(tlsOpts, (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === HEALTH_PATH) {
    const body = JSON.stringify({ ok: true, service: SERVICE, upstream: UPSTREAM_HOST + ':' + UPSTREAM_PORT, tls: true });
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
    return;
  }

  /* Same bounded retry as https_443_proxy.cjs: the upstream restarts on its
     own (watchdog / start_all / memory pressure) and for a second or two the
     port answers ECONNREFUSED. GET/HEAD only - a streamed request body is
     consumed by the first attempt and cannot be replayed safely. */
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
        console.error(stamp() + ' ' + SERVICE + ': upstream ' + UPSTREAM_HOST + ':' + UPSTREAM_PORT +
          ' ' + (e.code || e.message) + ', retry ' + (attempt + 1) + '/2 in ' + delay + 'ms');
        setTimeout(() => forward(attempt + 1), delay);
        return;
      }
      if (!res.headersSent) {
        const body = JSON.stringify({ ok: false, error: 'upstream ' + UPSTREAM_HOST + ':' + UPSTREAM_PORT + ' unreachable: ' +e.message });
        res.writeHead(502, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
        res.end(body);
      } else {
        res.destroy();
      }
    });
    if (attempt > 0 || req.readableEnded) up.end();
    else req.pipe(up);
  }
  forward(0);
});

// Websocket / upgrade passthrough: raw tunnel to the upstream.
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
  console.error(stamp() + ' ' + SERVICE + ': server error ' + e.code + ' ' + e.message);
  if (e.code === 'EADDRINUSE') process.exit(1);
});

server.listen(LISTEN_PORT, '0.0.0.0', () => {
  console.log(stamp() + ' ' + SERVICE + ': listening 0.0.0.0:' + LISTEN_PORT +
    ' -> ' + UPSTREAM_HOST + ':' + UPSTREAM_PORT + ' (https, cert tls\\cert.pem)');
});
