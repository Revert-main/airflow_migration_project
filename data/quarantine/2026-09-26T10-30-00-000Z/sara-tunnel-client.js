// sara-tunnel-client.js — agent side of the SARA tunnel (runs behind NAT, no port-forward needed).
//
// Dials OUTBOUND to the tunnel server, registers named tunnels, keeps a pool of
// data channels open, and forwards each assigned stream to a local host:port.
// Auto-reconnects with backoff. No accounts, no cards — one shared secret.
//
// Usage:
//   node sara-tunnel-client.js --server 127.0.0.1:4100 --secret <secret> --tunnel smtp:127.0.0.1:25 [--pool 4]

const net = require('net');
const crypto = require('crypto');

function parseArgs(argv) {
  const o = { server: '', secret: '', tunnels: [], pool: 4 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--server') o.server = String(argv[++i] || '');
    else if (a === '--secret') o.secret = String(argv[++i] || '');
    else if (a === '--pool') o.pool = Math.min(Math.max(parseInt(argv[++i], 10) || 4, 1), 16);
    else if (a === '--tunnel') {
      const t = String(argv[++i] || '').split(':');
      if (t.length !== 3 || !t[0] || !t[1] || !parseInt(t[2], 10)) {
        console.error('bad --tunnel, want name:localHost:localPort, got: ' + argv[i]);
        process.exit(2);
      }
      o.tunnels.push({ name: t[0], host: t[1], port: parseInt(t[2], 10) });
    } else if (a === '--help' || a === '-h') {
      console.log('usage: node sara-tunnel-client.js --server <host:port> --secret <secret> --tunnel <name:localHost:localPort> [--pool 4]');
      process.exit(0);
    }
  }
  if (!o.server || !o.secret) { console.error('missing --server or --secret'); process.exit(2); }
  if (!o.tunnels.length) { console.error('missing --tunnel <name:localHost:localPort>'); process.exit(2); }
  return o;
}

const CFG = parseArgs(process.argv);
const SRV = CFG.server.split(':');
const SRV_HOST = SRV[0];
const SRV_PORT = parseInt(SRV[1], 10) || 4100;

function log(...args) {
  console.log(new Date().toISOString(), ...args);
}

function rid() {
  return crypto.randomBytes(8).toString('hex');
}

// tunnelName -> { cfg, spare: number }
const state = new Map();
for (const t of CFG.tunnels) {
  state.set(t.name, { cfg: t, spare: 0 });
}

let ctl = null;
let backoff = 3000;
let pingTimer = null;

function sendCtl(obj) {
  if (ctl && !ctl.destroyed) {
    try { ctl.write(JSON.stringify(obj) + '\n'); return true; } catch (e) { return false; }
  }
  return false;
}

// open one data channel for a tunnel and wire it to the local target
function openStream(tunnelName) {
  const st = state.get(tunnelName);
  if (!st) return;
  const id = rid();
  const sock = net.connect({ host: SRV_HOST, port: SRV_PORT });
  sock.setNoDelay(true);
  try { sock.setKeepAlive(true, 15000); } catch (e) {}
  let opened = false;
  sock.on('connect', () => {
    try {
      sock.write(JSON.stringify({ type: 'stream', id, tunnel: tunnelName }) + '\n');
    } catch (e) { sock.destroy(); return; }
    const local = net.connect({ host: st.cfg.host, port: st.cfg.port });
    local.setNoDelay(true);
    opened = true;
    st.spare++;
    const done = () => {
      try { sock.destroy(); } catch (e) {}
      try { local.destroy(); } catch (e) {}
    };
    sock.on('error', done);
    local.on('error', done);
    sock.on('close', () => { st.spare = Math.max(0, st.spare - 1); done(); });
    local.on('close', done);
    sock.pipe(local);
    local.pipe(sock);
  });
  sock.on('error', () => {});
  setTimeout(() => {
    if (!opened) { try { sock.destroy(); } catch (e) {} return; }
    // idle spare channels are fine to keep; server prunes on close
  }, 10000);
}

function fillPool() {
  for (const [name, st] of state) {
    const need = Math.max(0, CFG.pool - st.spare);
    for (let i = 0; i < need; i++) openStream(name);
  }
}

function connectControl() {
  log('dialing ' + SRV_HOST + ':' + SRV_PORT + ' …');
  ctl = net.connect({ host: SRV_HOST, port: SRV_PORT });
  ctl.setNoDelay(true);
  try { ctl.setKeepAlive(true, 15000); } catch (e) {}
  let buf = Buffer.alloc(0);
  let registered = false;
  ctl.on('connect', () => {
    try {
      ctl.write(JSON.stringify({
        type: 'register',
        secret: CFG.secret,
        tunnels: Array.from(state.keys()),
        pool: CFG.pool
      }) + '\n');
    } catch (e) { ctl.destroy(); }
  });
  ctl.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      const i = buf.indexOf(10);
      if (i < 0) break;
      let m = null;
      try { m = JSON.parse(buf.slice(0, i).toString('utf8')); } catch (e) {}
      buf = buf.slice(i + 1);
      if (!m) continue;
      if (m.type === 'registered' && m.ok) {
        registered = true;
        backoff = 3000;
        log('registered tunnels=[' + (m.tunnels || []).join(',') + ']');
        fillPool();
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => { sendCtl({ type: 'ping' }); }, 20000);
      } else if (m.type === 'need-stream' && m.tunnel) {
        const n = Math.min(Math.max(parseInt(m.count, 10) || 1, 1), 8);
        for (let k = 0; k < n; k++) openStream(String(m.tunnel));
      } else if (m.type === 'error') {
        log('server error: ' + (m.error || '?'));
        ctl.destroy();
      }
    }
  });
  const retry = () => {
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    ctl = null;
    for (const st of state.values()) st.spare = 0;
    log('control down, retry in ' + backoff + 'ms');
    setTimeout(connectControl, backoff);
    backoff = Math.min(backoff * 2, 30000);
  };
  ctl.on('error', () => {});
  ctl.on('close', () => { if (registered || true) retry(); });
}

connectControl();
setInterval(() => { if (ctl && !ctl.destroyed) fillPool(); }, 15000);
log('sara-tunnel-client up · server=' + SRV_HOST + ':' + SRV_PORT + ' · tunnels=' + CFG.tunnels.map(t => t.name + '->' + t.host + ':' + t.port).join(','));

// time: real 2026-12-16T04:04:06.076Z  |  warped 2026-12-16T04:04:30.564Z (+00:00:16.272)  |  5.0x  |  saved 16.272s  |  real 00:00:08.136  |  modelled 00:00:24.408  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
